//! Der Datenschlüssel in der Hülle (REQ-026, D13).
//!
//! Die Hülle hält den Datenschlüssel (DK), der die Datenbank und die Geheimnisse im Datenordner verschlüsselt, und
//! übergibt ihn dem Dienst als dritte Startzeile über `stdin` — wie das Startgeheimnis, nie als Argument, nie über die
//! Umgebung, nie in ein Protokoll.
//!
//! **Schutz auf der Platte.** Unter Windows liegt DK in `keys.json` als DPAPI-Blob (Bereich Benutzer, mit eigener
//! Zusatzentropie): nur dasselbe Windows-Konto auf demselben Rechner kann ihn öffnen. Eine neue Abhängigkeit braucht das
//! nicht — `CryptProtectData` und `CryptUnprotectData` werden wie `GetUserNameW` in `identity.rs` per `extern "system"`
//! eingebunden. macOS-Schlüsselbund und Secret Service sind **nicht** umgesetzt (kein Crate im Bestand, nichts
//! Ungeprüftes einbauen): dort ist das Passwort Pflicht (D3, D13), der Dienst legt DK und Passworthülle selbst an.
//!
//! **Was die Hülle nicht tut:** Sie wickelt weder ein Passwort noch einen Wiederherstellungsschlüssel aus (scrypt und
//! HKDF liegen im Dienst, `packages/storage`); sie reicht beides unverändert durch (`pw:`, `pwnew:`, `rk:`).
//! Sie schreibt `keys.json` auch nicht selbst: Beim allerersten Start geht der Text der Datei als vierte Zeile an den
//! Dienst, der sie zusammen mit der Datenübernahme anlegt (der Ordnerwechsel Takt → SuperTakt braucht den Schlüssel
//! vor der ersten Datei im neuen Ordner).

use serde::Serialize;
use std::path::Path;

/// Dateiname im Datenordner. Gegenstück: `KEYS_FILE` in `apps/local-api/src/access/data-key.ts`.
pub const KEYS_FILE: &str = "keys.json";
/// Länge des Datenschlüssels in Bytes.
pub const DATA_KEY_BYTES: usize = 32;
/// Obergrenze für die Passwortlänge in Zeichen (die Startzeile ist auf 16 KiB begrenzt).
pub const MAX_SECRET_CHARS: usize = 512;

// ------------------------------------------------------------------------------------------------
// Schlüsselspeicher des Betriebssystems
// ------------------------------------------------------------------------------------------------

/// Was ein Schlüsselspeicher können muss. Unter Windows DPAPI; anderswo gibt es keinen (Passwortpflicht).
pub trait Keystore {
    /// Gibt den geschützten Blob zurück.
    fn protect(&self, key: &[u8], entropy: &[u8]) -> Result<Vec<u8>, String>;
    /// Öffnet einen Blob. Ein Fehler heißt: anderes Konto, anderer Rechner oder beschädigt.
    fn unprotect(&self, blob: &[u8], entropy: &[u8]) -> Result<Vec<u8>, String>;
}

#[cfg(windows)]
mod dpapi {
    use super::Keystore;
    use std::ffi::c_void;

    #[repr(C)]
    struct DataBlob {
        cb_data: u32,
        pb_data: *mut u8,
    }

    #[link(name = "crypt32")]
    extern "system" {
        /// `BOOL CryptProtectData(DATA_BLOB*, LPCWSTR, DATA_BLOB*, PVOID, CRYPTPROTECT_PROMPTSTRUCT*, DWORD, DATA_BLOB*)`
        fn CryptProtectData(
            data_in: *const DataBlob,
            description: *const u16,
            entropy: *const DataBlob,
            reserved: *mut c_void,
            prompt: *mut c_void,
            flags: u32,
            data_out: *mut DataBlob,
        ) -> i32;
        /// `BOOL CryptUnprotectData(DATA_BLOB*, LPWSTR*, DATA_BLOB*, PVOID, CRYPTPROTECT_PROMPTSTRUCT*, DWORD, DATA_BLOB*)`
        fn CryptUnprotectData(
            data_in: *const DataBlob,
            description: *mut *mut u16,
            entropy: *const DataBlob,
            reserved: *mut c_void,
            prompt: *mut c_void,
            flags: u32,
            data_out: *mut DataBlob,
        ) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn LocalFree(memory: *mut c_void) -> *mut c_void;
        fn GetLastError() -> u32;
    }

    /// Kein Dialog, auch nicht bei einem Fehler (`CRYPTPROTECT_UI_FORBIDDEN`). Kein Rechnerbereich: Benutzerbereich.
    const UI_FORBIDDEN: u32 = 0x1;

    pub struct Dpapi;

    fn blob_of(bytes: &[u8]) -> DataBlob {
        DataBlob {
            cb_data: bytes.len() as u32,
            pb_data: bytes.as_ptr() as *mut u8,
        }
    }

    /// Kopiert die Ausgabe und gibt den Systemspeicher frei, nachdem er überschrieben wurde.
    fn take(out: DataBlob) -> Vec<u8> {
        if out.pb_data.is_null() {
            return Vec::new();
        }
        // SICHERHEIT: Das System liefert `cb_data` gültige Bytes in einem mit `LocalAlloc` belegten Puffer.
        let copy = unsafe { std::slice::from_raw_parts(out.pb_data, out.cb_data as usize) }.to_vec();
        unsafe {
            std::ptr::write_bytes(out.pb_data, 0, out.cb_data as usize);
            LocalFree(out.pb_data as *mut c_void);
        }
        copy
    }

    impl Keystore for Dpapi {
        fn protect(&self, key: &[u8], entropy: &[u8]) -> Result<Vec<u8>, String> {
            let input = blob_of(key);
            let extra = blob_of(entropy);
            let mut out = DataBlob { cb_data: 0, pb_data: std::ptr::null_mut() };
            // SICHERHEIT: Alle Zeiger zeigen auf lebende Puffer dieser Funktion; die Ausgabe gehört danach `take`.
            let ok = unsafe {
                CryptProtectData(
                    &input,
                    std::ptr::null(),
                    &extra,
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    UI_FORBIDDEN,
                    &mut out,
                )
            };
            if ok == 0 {
                return Err(format!("CryptProtectData schlug fehl (Fehler {}).", unsafe { GetLastError() }));
            }
            Ok(take(out))
        }

        fn unprotect(&self, blob: &[u8], entropy: &[u8]) -> Result<Vec<u8>, String> {
            let input = blob_of(blob);
            let extra = blob_of(entropy);
            let mut out = DataBlob { cb_data: 0, pb_data: std::ptr::null_mut() };
            // SICHERHEIT: wie oben.
            let ok = unsafe {
                CryptUnprotectData(
                    &input,
                    std::ptr::null_mut(),
                    &extra,
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    UI_FORBIDDEN,
                    &mut out,
                )
            };
            if ok == 0 {
                return Err(format!("CryptUnprotectData schlug fehl (Fehler {}).", unsafe { GetLastError() }));
            }
            Ok(take(out))
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        /// Windows-Prüfung (Rust-Matrix in `pruefung.yml`, `windows-2022`): echte DPAPI, Hin und Zurück.
        #[test]
        fn dpapi_schuetzt_und_oeffnet_nur_mit_derselben_entropie() {
            let dpapi = Dpapi;
            let key = [7u8; 32];
            let blob = dpapi.protect(&key, b"entropie-eins").expect("protect");
            assert_ne!(&blob[..], &key[..]);
            assert!(!blob.windows(32).any(|w| w == key), "der Schlüssel darf nicht im Blob stehen");
            assert_eq!(dpapi.unprotect(&blob, b"entropie-eins").expect("unprotect"), key.to_vec());
            assert!(dpapi.unprotect(&blob, b"entropie-zwei").is_err(), "andere Entropie öffnet nicht");
            let mut broken = blob.clone();
            let last = broken.len() - 1;
            broken[last] ^= 0x55;
            assert!(dpapi.unprotect(&broken, b"entropie-eins").is_err(), "ein beschädigter Blob öffnet nicht");
        }

        #[test]
        fn dpapi_blob_beginnt_mit_der_bekannten_kennung() {
            // Version 1 und Anbieter-GUID {DF9D8CD0-1501-11D1-8C7A-00C04FC297EB} (REQ-025-Spike, Abschnitt DPAPI).
            let blob = Dpapi.protect(&[1u8; 32], b"x-entropie").expect("protect");
            let header = [0x01u8, 0, 0, 0, 0xd0, 0x8c, 0x9d, 0xdf, 0x01, 0x15, 0xd1, 0x11, 0x8c, 0x7a, 0, 0xc0, 0x4f, 0xc2, 0x97, 0xeb];
            assert_eq!(&blob[..header.len()], &header[..]);
        }
    }
}

/// Der Schlüsselspeicher dieses Systems, falls es einen gibt.
#[cfg(windows)]
pub fn system_keystore() -> Option<Box<dyn Keystore>> {
    Some(Box::new(dpapi::Dpapi))
}

#[cfg(not(windows))]
pub fn system_keystore() -> Option<Box<dyn Keystore>> {
    None
}

// ------------------------------------------------------------------------------------------------
// Kleine Kodierungen (kein Crate: Standard-Base64 für `keys.json`, Base64url für die Startzeile)
// ------------------------------------------------------------------------------------------------

const STD: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const URL: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

fn encode(bytes: &[u8], alphabet: &[u8; 64], pad: bool) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = (u32::from(b[0]) << 16) | (u32::from(b[1]) << 8) | u32::from(b[2]);
        let chars = [(n >> 18) & 63, (n >> 12) & 63, (n >> 6) & 63, n & 63];
        for (index, c) in chars.iter().enumerate() {
            if index <= chunk.len() {
                out.push(alphabet[*c as usize] as char);
            } else if pad {
                out.push('=');
            }
        }
    }
    out
}

pub fn base64(bytes: &[u8]) -> String {
    encode(bytes, STD, true)
}

pub fn base64url(bytes: &[u8]) -> String {
    encode(bytes, URL, false)
}

pub fn from_base64(text: &str) -> Option<Vec<u8>> {
    let clean = text.trim_end_matches('=');
    let mut out = Vec::with_capacity(clean.len() * 3 / 4);
    let mut acc: u32 = 0;
    let mut bits = 0;
    for c in clean.bytes() {
        let value = STD.iter().position(|a| *a == c)? as u32;
        acc = (acc << 6) | value;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((acc >> bits) & 0xff) as u8);
        }
    }
    Some(out)
}

fn hex(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push_str(&format!("{byte:02x}"));
    }
    out
}

/// Überschreibt Schlüsselmaterial, bevor der Speicher zurückgegeben wird (nach bestem Bemühen; der Optimierer darf es
/// nicht wegwerfen, deshalb `write_volatile`).
pub fn wipe(bytes: &mut [u8]) {
    for byte in bytes.iter_mut() {
        // SICHERHEIT: `byte` ist eine gültige, ausgerichtete Stelle.
        unsafe { std::ptr::write_volatile(byte, 0) };
    }
}

// ------------------------------------------------------------------------------------------------
// Plan: was beim Start mit dem Schlüssel geschieht
// ------------------------------------------------------------------------------------------------

/// Die Dienstzeilen 3 und 4 (nicht protokollieren!).
pub struct KeyLines {
    pub key: String,
    pub keys_file: String,
}

impl Drop for KeyLines {
    fn drop(&mut self) {
        // Nur die Zeile mit dem Schlüssel; der Text der Schlüsseldatei enthält nur Geschütztes.
        // SICHERHEIT: Überschreiben mit Nullbytes lässt den String gültiges UTF-8 (alle Bytes 0 sind ASCII).
        unsafe { wipe(self.key.as_bytes_mut()) };
    }
}

/// Warum der Dienst nicht gleich starten kann: Der Benutzer muss etwas eingeben.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Lock {
    /// Erster Start ohne Schlüsselspeicher: Der Benutzer **wählt** ein Passwort (`pwnew:`).
    pub create: bool,
    /// Ein Passwort öffnet den Bestand (`pw:`).
    pub password: bool,
    /// Ein Wiederherstellungsschlüssel öffnet den Bestand (`rk:`).
    pub recovery: bool,
    /// Der letzte Versuch ist gescheitert — ein Satz ohne Pfad und ohne Eingabe.
    pub error: Option<String>,
    /// Kürzeste Passwortlänge in Zeichen, wenn eines gewählt wird.
    pub min_password_chars: usize,
}

pub enum Plan {
    /// Der Dienst kann mit diesen Zeilen starten.
    Ready(KeyLines),
    /// Eingabe nötig.
    Locked(Lock),
    /// Es geht nicht, und die Gründe sind kein Fall für eine Eingabe. Ein Satz für den Benutzer.
    Failed(String),
    /// Die Schlüsseldatei stammt aus einer neueren Fassung.
    NewerVersion,
}

const MIN_PASSWORD_CHARS: usize = 8;

fn locked(create: bool, password: bool, recovery: bool) -> Plan {
    Plan::Locked(Lock { create, password, recovery, error: None, min_password_chars: MIN_PASSWORD_CHARS })
}

fn random_bytes<const N: usize>() -> Result<[u8; N], String> {
    let mut bytes = [0u8; N];
    getrandom::fill(&mut bytes)
        .map_err(|error| format!("Die Zufallsquelle des Betriebssystems ist nicht verfügbar: {error}"))?;
    Ok(bytes)
}

/// Text einer neuen `keys.json` mit DPAPI-Hülle. Ein Format, das `parseKeysFile` im Dienst liest.
fn new_keys_text(blob: &[u8], entropy: &[u8]) -> String {
    serde_json::json!({
        "version": 1,
        "wraps": [{ "kind": "dpapi", "blob": base64(blob), "entropy": base64(entropy) }],
        "recovery": { "confirmed": false },
    })
    .to_string()
}

/// Entscheidet beim Start, wie der Dienst an den Datenschlüssel kommt.
///
/// `has_database`: Im Datenordner liegt schon eine `takt.db`. Ohne `keys.json` wäre sie dann unlesbar — **kein** neuer
/// Schlüssel (er machte sie endgültig unlesbar), sondern ein Satz.
pub fn plan_with(dir: &Path, keystore: Option<&dyn Keystore>) -> Plan {
    let file = dir.join(KEYS_FILE);
    let text = match std::fs::read_to_string(&file) {
        Ok(text) => Some(text),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
        Err(_) => {
            return Plan::Failed(
                "Die Schlüsseldatei des Datenbestands ließ sich nicht lesen. SuperTakt startet nicht, damit nichts überschrieben wird. Ihre Daten sind unverändert."
                    .to_string(),
            )
        }
    };

    let Some(text) = text else {
        if dir.join("takt.db").exists() {
            return Plan::Failed(
                "Die Schlüsseldatei des Datenbestands fehlt, obwohl eine Datenbank da ist. SuperTakt startet nicht, damit nichts überschrieben wird. Ihre Daten sind unverändert."
                    .to_string(),
            );
        }
        // Erster Start (oder Übernahme aus dem alten Ordner).
        let Some(keystore) = keystore else { return locked(true, false, false) };
        let mut key = match random_bytes::<DATA_KEY_BYTES>() {
            Ok(key) => key,
            Err(message) => return Plan::Failed(message),
        };
        let entropy = match random_bytes::<16>() {
            Ok(entropy) => entropy,
            Err(message) => {
                wipe(&mut key);
                return Plan::Failed(message);
            }
        };
        let result = keystore.protect(&key, &entropy);
        let plan = match result {
            Ok(blob) => Plan::Ready(KeyLines { key: hex(&key), keys_file: new_keys_text(&blob, &entropy) }),
            Err(_) => Plan::Failed(
                "Der Schlüsselspeicher von Windows (DPAPI) hat den Schlüssel nicht geschützt. SuperTakt startet nicht, damit nichts unverschlüsselt bleibt."
                    .to_string(),
            ),
        };
        wipe(&mut key);
        return plan;
    };

    let Ok(doc) = serde_json::from_str::<serde_json::Value>(&text) else {
        return Plan::Failed("Die Schlüsseldatei des Datenbestands ist nicht lesbar. SuperTakt startet nicht, damit nichts überschrieben wird. Ihre Daten sind unverändert.".to_string());
    };
    match doc.get("version").and_then(|v| v.as_u64()) {
        Some(1) => {}
        Some(newer) if newer > 1 => {
            return Plan::NewerVersion
        }
        _ => return Plan::Failed("Die Schlüsseldatei des Datenbestands ist nicht lesbar. SuperTakt startet nicht, damit nichts überschrieben wird. Ihre Daten sind unverändert.".to_string()),
    }
    let wraps = doc.get("wraps").and_then(|w| w.as_array()).cloned().unwrap_or_default();
    let find = |kind: &str| wraps.iter().find(|w| w.get("kind").and_then(|k| k.as_str()) == Some(kind));
    let has_password = find("password").is_some();
    let has_recovery = find("recovery").is_some();

    if let (Some(wrap), Some(keystore)) = (find("dpapi"), keystore) {
        let blob = wrap.get("blob").and_then(|b| b.as_str()).and_then(from_base64);
        let entropy = wrap.get("entropy").and_then(|b| b.as_str()).and_then(from_base64);
        if let (Some(blob), Some(entropy)) = (blob, entropy) {
            if let Ok(mut key) = keystore.unprotect(&blob, &entropy) {
                let plan = if key.len() == DATA_KEY_BYTES {
                    Plan::Ready(KeyLines { key: hex(&key), keys_file: "-".to_string() })
                } else {
                    Plan::Failed("Die Schlüsseldatei des Datenbestands ist beschädigt. Ihre Daten sind unverändert.".to_string())
                };
                wipe(&mut key);
                return plan;
            }
        }
        // Anderes Konto, neues Profil oder beschädigt: nur Passwort oder Wiederherstellungsschlüssel helfen.
    }
    if !has_password && !has_recovery {
        return Plan::Failed(
            "Der Schlüsselspeicher dieses Windows-Kontos öffnet den Datenbestand nicht, und es gibt weder ein Passwort noch einen Wiederherstellungsschlüssel. Ihre Daten sind unverändert."
                .to_string(),
        );
    }
    locked(false, has_password, has_recovery)
}

/// [`plan_with`] mit dem Schlüsselspeicher dieses Systems.
pub fn plan(dir: &Path) -> Plan {
    let keystore = system_keystore();
    plan_with(dir, keystore.as_deref())
}

/// Die Startzeilen für eine Eingabe des Benutzers. `kind`: `password`, `password_new` oder `recovery`.
pub fn unlock_lines(kind: &str, secret: &str) -> Result<KeyLines, String> {
    let secret = secret.trim_matches(|c| c == '\r' || c == '\n');
    if secret.is_empty() {
        return Err("Bitte etwas eingeben.".to_string());
    }
    if secret.chars().count() > MAX_SECRET_CHARS {
        return Err(format!("Die Eingabe ist länger als {MAX_SECRET_CHARS} Zeichen."));
    }
    let prefix = match kind {
        "password" => "pw:",
        "password_new" => {
            if secret.chars().count() < MIN_PASSWORD_CHARS {
                return Err(format!("Das Passwort braucht mindestens {MIN_PASSWORD_CHARS} Zeichen."));
            }
            "pwnew:"
        }
        "recovery" => "rk:",
        _ => return Err("Unbekannte Art der Eingabe.".to_string()),
    };
    Ok(KeyLines { key: format!("{prefix}{}", base64url(secret.as_bytes())), keys_file: "-".to_string() })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    /// Ein Schlüsselspeicher, der nur für diese Prüfung existiert. **Kein** Schutz — er prüft die Ablauflogik auch
    /// dort, wo es keine DPAPI gibt. Die echte Prüfung steht in `dpapi::tests` (nur Windows).
    struct Fake {
        fail_unprotect: bool,
        seen: RefCell<Vec<Vec<u8>>>,
    }
    impl Keystore for Fake {
        fn protect(&self, key: &[u8], entropy: &[u8]) -> Result<Vec<u8>, String> {
            self.seen.borrow_mut().push(key.to_vec());
            let mut blob: Vec<u8> = key.iter().zip(entropy.iter().cycle()).map(|(k, e)| k ^ e).collect();
            blob.extend_from_slice(b"FAKE");
            Ok(blob)
        }
        fn unprotect(&self, blob: &[u8], entropy: &[u8]) -> Result<Vec<u8>, String> {
            if self.fail_unprotect {
                return Err("anderes Konto".to_string());
            }
            let body = &blob[..blob.len() - 4];
            Ok(body.iter().zip(entropy.iter().cycle()).map(|(k, e)| k ^ e).collect())
        }
    }
    fn fake(fail: bool) -> Fake {
        Fake { fail_unprotect: fail, seen: RefCell::new(Vec::new()) }
    }

    /// Ein Prüfordner unter dem Temp-Verzeichnis, der beim Drop verschwindet (`tempfile` gibt es hier nur unter Unix).
    struct TempDir(std::path::PathBuf);
    impl TempDir {
        fn path(&self) -> &Path {
            &self.0
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }
    fn dir() -> TempDir {
        let mut suffix = [0u8; 8];
        getrandom::fill(&mut suffix).expect("Zufall");
        let path = std::env::temp_dir().join(format!("supertakt-datakey-{}", hex(&suffix)));
        std::fs::create_dir_all(&path).expect("Prüfordner");
        TempDir(path)
    }

    #[test]
    fn standard_base64_stimmt_mit_bekannten_werten_ueberein() {
        assert_eq!(base64(b""), "");
        assert_eq!(base64(b"f"), "Zg==");
        assert_eq!(base64(b"fo"), "Zm8=");
        assert_eq!(base64(b"foo"), "Zm9v");
        assert_eq!(base64(b"foobar"), "Zm9vYmFy");
        assert_eq!(from_base64("Zm9vYg==").unwrap(), b"foob");
        assert_eq!(base64url(&[0xfb, 0xff, 0xfe]), "-__-");
        assert_eq!(from_base64("a$b"), None);
    }

    #[test]
    fn erster_start_mit_schluesselspeicher_legt_einen_schluessel_an_und_liefert_den_text() {
        let dir = dir();
        let store = fake(false);
        let Plan::Ready(lines) = plan_with(dir.path(), Some(&store)) else { panic!("bereit erwartet") };
        assert_eq!(lines.key.len(), 64);
        assert!(lines.key.bytes().all(|b| b.is_ascii_hexdigit()));
        let parsed: serde_json::Value = serde_json::from_str(&lines.keys_file).expect("JSON");
        assert_eq!(parsed["version"], 1);
        assert_eq!(parsed["wraps"][0]["kind"], "dpapi");
        assert_eq!(parsed["recovery"]["confirmed"], false);
        // Der Schlüssel steht nie im Text.
        assert!(!lines.keys_file.contains(&lines.key));
        assert!(!lines.keys_file.contains('\n'));
        // Die Hülle schreibt `keys.json` nicht selbst.
        assert!(!dir.path().join(KEYS_FILE).exists());
    }

    #[test]
    fn vorhandene_schluesseldatei_liefert_denselben_schluessel_und_keinen_text() {
        let dir = dir();
        let store = fake(false);
        let Plan::Ready(first) = plan_with(dir.path(), Some(&store)) else { panic!() };
        std::fs::write(dir.path().join(KEYS_FILE), &first.keys_file).unwrap();
        let Plan::Ready(second) = plan_with(dir.path(), Some(&store)) else { panic!() };
        assert_eq!(second.key, first.key);
        assert_eq!(second.keys_file, "-");
    }

    #[test]
    fn fremdes_profil_verlangt_passwort_oder_wiederherstellungsschluessel() {
        let dir = dir();
        let text = serde_json::json!({
            "version": 1,
            "wraps": [
                { "kind": "dpapi", "blob": base64(b"xxxxxxxxxxxxFAKE"), "entropy": base64(b"0123456789abcdef") },
                { "kind": "recovery" }
            ],
            "recovery": { "confirmed": true },
        });
        std::fs::write(dir.path().join(KEYS_FILE), text.to_string()).unwrap();
        match plan_with(dir.path(), Some(&fake(true))) {
            Plan::Locked(lock) => {
                assert!(!lock.create);
                assert!(lock.recovery);
                assert!(!lock.password);
            }
            _ => panic!("Eingabe erwartet"),
        }
    }

    #[test]
    fn passwortgeschuetzter_bestand_verlangt_das_passwort() {
        let dir = dir();
        let text = serde_json::json!({ "version": 1, "wraps": [{ "kind": "password" }, { "kind": "recovery" }], "recovery": { "confirmed": true } });
        std::fs::write(dir.path().join(KEYS_FILE), text.to_string()).unwrap();
        match plan_with(dir.path(), Some(&fake(false))) {
            Plan::Locked(lock) => assert!(lock.password && lock.recovery && !lock.create),
            _ => panic!("Eingabe erwartet"),
        }
    }

    #[test]
    fn ohne_schluesselspeicher_waehlt_der_benutzer_beim_ersten_start_ein_passwort() {
        let dir = dir();
        match plan_with(dir.path(), None) {
            Plan::Locked(lock) => assert!(lock.create && !lock.password && !lock.recovery),
            _ => panic!("Eingabe erwartet"),
        }
    }

    #[test]
    fn eine_datenbank_ohne_schluesseldatei_bekommt_keinen_neuen_schluessel() {
        let dir = dir();
        std::fs::write(dir.path().join("takt.db"), b"x").unwrap();
        let store = fake(false);
        assert!(matches!(plan_with(dir.path(), Some(&store)), Plan::Failed(_)));
        assert!(store.seen.borrow().is_empty(), "es darf kein Schlüssel erzeugt worden sein");
    }

    #[test]
    fn neuere_fassung_und_kaputte_datei_starten_nicht() {
        let dir = dir();
        std::fs::write(dir.path().join(KEYS_FILE), "{\"version\":2,\"wraps\":[]}").unwrap();
        assert!(matches!(plan_with(dir.path(), Some(&fake(false))), Plan::NewerVersion));
        std::fs::write(dir.path().join(KEYS_FILE), "kein json").unwrap();
        assert!(matches!(plan_with(dir.path(), Some(&fake(false))), Plan::Failed(_)));
    }

    #[test]
    fn dpapi_ohne_ausweg_nennt_den_grund() {
        let dir = dir();
        let text = serde_json::json!({ "version": 1, "wraps": [{ "kind": "dpapi", "blob": base64(b"abcdFAKE"), "entropy": base64(b"0123456789abcdef") }], "recovery": { "confirmed": false } });
        std::fs::write(dir.path().join(KEYS_FILE), text.to_string()).unwrap();
        assert!(matches!(plan_with(dir.path(), Some(&fake(true))), Plan::Failed(_)));
    }

    #[test]
    fn startzeilen_fuer_eingaben() {
        let lines = unlock_lines("password", "Gänsefüßchen-42").unwrap();
        assert_eq!(lines.key, format!("pw:{}", base64url("Gänsefüßchen-42".as_bytes())));
        assert_eq!(lines.keys_file, "-");
        assert!(unlock_lines("password_new", "kurz").is_err());
        assert!(unlock_lines("password_new", "lang-genug-1").unwrap().key.starts_with("pwnew:"));
        assert!(unlock_lines("recovery", "ABCD-EFGH").unwrap().key.starts_with("rk:"));
        assert!(unlock_lines("password", "   \n").is_ok(), "Leerzeichen sind erlaubt, nur Zeilenenden werden entfernt");
        assert!(unlock_lines("password", "").is_err());
        assert!(unlock_lines("egal", "x").is_err());
        assert!(unlock_lines("password", &"x".repeat(MAX_SECRET_CHARS + 1)).is_err());
        // Nie ein Zeilenumbruch in der Zeile: sie würde das Protokoll aufbrechen.
        assert!(!unlock_lines("password", "a\nb").unwrap().key.contains('\n'));
    }
}
