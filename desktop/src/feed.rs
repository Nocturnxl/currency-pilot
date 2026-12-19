//! One input is accepted from the renderer: the starting UNIX second of a
//! completed PoE 2 exchange hour. No URLs, credentials, file names or order APIs.
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    ffi::c_void,
    fs, io,
    path::Path,
    ptr::{null, null_mut},
    sync::{
        atomic::{AtomicU64, Ordering},
        LazyLock, Mutex,
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use windows_sys::Win32::Networking::WinHttp::*;

const HOST: &str = "web.poecdn.com";
const LIMIT: usize = 24 * 1024 * 1024;
const HOUR: u64 = 3600;
const CATALOG: &str = include_str!("../../ui/catalog.json");
static KEYS: LazyLock<HashMap<String, String>> = LazyLock::new(|| {
    let v: Value = serde_json::from_str(CATALOG).unwrap();
    v.as_object()
        .unwrap()
        .iter()
        .map(|(k, v)| (v["metadata"].as_str().unwrap().to_owned(), k.to_owned()))
        .collect()
});
pub fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}
fn utf16(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

struct Handle(*mut c_void);
impl Drop for Handle {
    fn drop(&mut self) {
        unsafe {
            WinHttpCloseHandle(self.0);
        }
    }
}
fn checked(handle: *mut c_void) -> Result<Handle, String> {
    if handle.is_null() {
        Err(net_error())
    } else {
        Ok(Handle(handle))
    }
}
fn net_error() -> String {
    let code = io::Error::last_os_error()
        .raw_os_error()
        .unwrap_or_default();
    format!("Could not reach the public exchange archive (Windows {code}). Check your connection.")
}
fn set(request: &Handle, opt: u32, val: u32) -> Result<(), String> {
    if unsafe { WinHttpSetOption(request.0, opt, (&val as *const u32).cast(), 4) } == 0 {
        Err(net_error())
    } else {
        Ok(())
    }
}

// Synchronous WinHTTP on a blocking thread. No callback may outlive a buffer.
// Windows checks HTTPS certificates and performs transparent decompression.
fn get(start: u64) -> Result<Vec<u8>, String> {
    let host = utf16(HOST);
    let agent = utf16(concat!(
        "CurrencyPilot/",
        env!("CARGO_PKG_VERSION"),
        " (standalone PoE2 calculator, public hourly digests)"
    ));
    let object = utf16(&format!("/api/currency-exchange/poe2/{start}"));
    let headers = utf16("Accept: application/json\r\n");
    unsafe {
        let session = checked(WinHttpOpen(
            agent.as_ptr(),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            null(),
            null(),
            0,
        ))?;
        if WinHttpSetTimeouts(session.0, 4500, 6000, 6000, 12000) == 0 {
            return Err(net_error());
        }
        let site = checked(WinHttpConnect(session.0, host.as_ptr(), 443, 0))?;
        let req = checked(WinHttpOpenRequest(
            site.0,
            null(),
            object.as_ptr(),
            null(),
            null(),
            null(),
            WINHTTP_FLAG_SECURE,
        ))?;
        set(
            &req,
            WINHTTP_OPTION_DISABLE_FEATURE,
            WINHTTP_DISABLE_COOKIES | WINHTTP_DISABLE_REDIRECTS,
        )?;
        set(&req, WINHTTP_OPTION_DECOMPRESSION, 3)?; // gzip + deflate
        if WinHttpSendRequest(
            req.0,
            headers.as_ptr(),
            (headers.len() - 1) as u32,
            null(),
            0,
            0,
            0,
        ) == 0
            || WinHttpReceiveResponse(req.0, null_mut()) == 0
        {
            return Err(net_error());
        }
        let mut status = 0u32;
        let mut size = 4u32;
        if WinHttpQueryHeaders(
            req.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            null(),
            (&mut status as *mut u32).cast(),
            &mut size,
            null_mut(),
        ) == 0
        {
            return Err(net_error());
        }
        match status {
            200 => (),
            404 => return Err("Not published yet".into()),
            429 => return Err("The exchange is rate limited. Try again in a few minutes.".into()),
            _ => return Err(format!("The public exchange returned HTTP {status}.")),
        }
        let mut data = Vec::with_capacity(4 * 1024 * 1024);
        let mut buf = [0u8; 32768];
        let timer = Instant::now();
        loop {
            let mut read = 0u32;
            if WinHttpReadData(req.0, buf.as_mut_ptr().cast(), buf.len() as u32, &mut read) == 0 {
                return Err(net_error());
            }
            if read == 0 {
                break;
            }
            if data.len() + read as usize > LIMIT || timer.elapsed() > Duration::from_secs(20) {
                return Err("Exchange response exceeded the safety limit.".into());
            }
            data.extend_from_slice(&buf[..read as usize]);
        }
        Ok(data)
    }
}

fn normalize(body: &[u8], start: u64) -> Result<Value, String> {
    let v: Value = serde_json::from_slice(body).map_err(|_| "The archive did not return JSON.")?;
    if v["next_change_id"].as_u64() == Some(start) {
        return Err("Not published yet".into());
    }
    if v["next_change_id"].as_u64() != Some(start + HOUR) {
        return Err("No matching hour in the archive.".into());
    }
    let mut out = json!({"start":start,"version":1,"leagues":{}});
    let mut seen = HashSet::new();
    for row in v["markets"].as_array().ok_or("Exchange markets missing.")? {
        let Some(league) = row["league"].as_str() else {
            continue;
        };
        if league.is_empty()
            || league.contains("(PL")
            || league.len() > 110
            || matches!(league, "__proto__" | "constructor" | "prototype")
        {
            continue;
        }
        let Some([a, b]) = row["market_pair"].as_array().map(Vec::as_slice) else {
            continue;
        };
        let (Some(a), Some(b)) = (a.as_str(), b.as_str()) else {
            continue;
        };
        if a == b {
            continue;
        }
        let volumes = &row["volume_traded"];
        let (Some(v1), Some(v2)) = (volumes[a].as_u64(), volumes[b].as_u64()) else {
            continue;
        };
        if v1 == 0 || v2 == 0 || v1 > 1_000_000_000_000 || v2 > 1_000_000_000_000 {
            continue;
        }
        let id = if a < b {
            (league, a, b)
        } else {
            (league, b, a)
        };
        if !seen.insert(id) {
            return Err("Duplicate markets in one digest.".into());
        }
        let frame = out["leagues"]
            .as_object_mut()
            .unwrap()
            .entry(league)
            .or_insert_with(|| json!({"pairs":[],"omitted":0}));
        let (Some(k1), Some(k2)) = (KEYS.get(a), KEYS.get(b)) else {
            frame["omitted"] = json!(frame["omitted"].as_u64().unwrap() + 1);
            continue;
        };
        let stock = &row["highest_stock"];
        frame["pairs"].as_array_mut().unwrap().push(json!([
            k1,
            k2,
            v1,
            v2,
            stock[a].as_u64().unwrap_or(0),
            stock[b].as_u64().unwrap_or(0)
        ]));
    }
    if out["leagues"]
        .as_object()
        .unwrap()
        .values()
        .all(|v| v["pairs"].as_array().unwrap().is_empty())
    {
        return Err("The digest contained no recognized trades.".into());
    }
    Ok(out)
}
static NEXT: Mutex<Option<Instant>> = Mutex::new(None);
static UNPUBLISHED_BOUNDARY: AtomicU64 = AtomicU64::new(0);
pub fn fetch(root: &Path, start: u64) -> Result<Value, String> {
    let boundary = now() / HOUR * HOUR;
    if !start.is_multiple_of(HOUR)
        || start >= boundary
        || start < boundary.saturating_sub(72 * HOUR)
    {
        return Err("Pick a completed hour from the last 72 hours.".into());
    }
    // Fixed-size ring of past immutable hours. Private leagues, user inputs,
    // and trading credentials are never persisted here.
    let dir = root.join("exchange-v1");
    let target = dir.join(format!("hour-{:02}.json", (start / HOUR) % 72));
    let mut gate = NEXT.lock().map_err(|_| "Exchange busy.")?;
    if target.is_file() && fs::metadata(&target).is_ok_and(|m| m.len() < 4_000_000) {
        if let Some(v) = fs::read(&target)
            .ok()
            .and_then(|buf| serde_json::from_slice::<Value>(&buf).ok())
        {
            if v["start"] == start && v["version"] == 1 && v["leagues"].is_object() {
                return Ok(v);
            }
        }
    }
    if start + HOUR == boundary && UNPUBLISHED_BOUNDARY.load(Ordering::Relaxed) == boundary {
        return Err("Not published yet".into());
    }
    if let Some(until) = *gate {
        let wait = until.saturating_duration_since(Instant::now());
        if wait > Duration::from_secs(3) {
            return Err("Archive cooling down after a rate limit. Please retry later.".into());
        }
        std::thread::sleep(wait)
    }
    let answer = get(start);
    let limited = answer.as_ref().is_err_and(|e| e.contains("rate limited"));
    *gate = Some(
        Instant::now()
            + if limited {
                Duration::from_secs(300)
            } else {
                Duration::from_millis(900)
            },
    );
    let parsed = answer.and_then(|body| normalize(&body, start));
    if start + HOUR == boundary && parsed.as_ref().is_err_and(|e| e == "Not published yet") {
        UNPUBLISHED_BOUNDARY.store(boundary, Ordering::Relaxed);
    }
    let v = parsed?;
    if fs::create_dir_all(&dir).is_ok() {
        let tmp = target.with_extension("part");
        if fs::write(&tmp, v.to_string()).is_ok() {
            let _ = fs::rename(tmp, &target);
        }
    }
    Ok(v)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn guard_expired_and_partial_hours() {
        let now_hour = now() / HOUR * HOUR;
        for t in [
            now_hour,
            now_hour + HOUR,
            now_hour - 73 * HOUR,
            now_hour - 5,
        ] {
            assert!(fetch(Path::new("."), t)
                .unwrap_err()
                .contains("completed hour"));
        }
    }
    #[test]
    fn ignore_unknown_items_and_reject_duplicate_pairs() {
        let a = "Metadata/Items/Currency/CurrencyModValues";
        let b = "Metadata/Items/Currency/CurrencyAddModToRare";
        let row = |x: &str, y: &str| json!({"league":"Autumn","market_pair":[x,y],"volume_traded":{(x):10,(y):50}});
        let payload = |p: Value| json!({"next_change_id":7200,"markets":[row(a,b),p]}).to_string();
        let out = normalize(payload(row(b, "unknown")).as_bytes(), 3600).unwrap();
        assert_eq!(out["leagues"]["Autumn"]["omitted"], 1);
        assert!(normalize(payload(row(b, a)).as_bytes(), 3600)
            .unwrap_err()
            .contains("Duplicate"));
        assert!(normalize(payload(row(a, b)).as_bytes(), 3600).is_err());
    }
    #[test]
    fn normalize_only_completed_markets() {
        let a = "Metadata/Items/Currency/CurrencyModValues";
        let b = "Metadata/Items/Currency/CurrencyAddModToRare";
        let pair =
            json!({"league":"Standard","market_pair":[a,b],"volume_traded":{(a):4,(b):1010}});
        let mut private = pair.clone();
        private["league"] = json!("Other (PL123)");
        let mut untraded = pair.clone();
        untraded["volume_traded"][a] = json!(0);
        let data = json!({"next_change_id":7200,"markets":[pair,private,untraded]}).to_string();
        let out = normalize(data.as_bytes(), 3600).unwrap();
        assert_eq!(out["leagues"].as_object().unwrap().len(), 1);
        assert_eq!(
            out["leagues"]["Standard"]["pairs"][0],
            json!(["divine", "exalted", 4, 1010, 0, 0])
        );
        assert!(normalize(data.as_bytes(), 7200).is_err());
        assert!(normalize(b"{}", 0).is_err());
    }
}
