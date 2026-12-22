// Jurnal HP ⇄ Google Drive: susunan folder sama dengan Taka (src/work.rs, src/gdrive.rs).
// My Drive/000. Assistant/Jurnal/<judul> · <4 huruf id>/catatan.json + gambar/<tanggal> foto 1.jpg
// Izin drive.file: hanya file buatan proyek Google "Taka Jurnal" (Taka di laptop dan halaman ini) yang terlihat.
// Dipakai halaman lewat window.claude.use() (daftar catatan) dan window.gambar (isi gambar), sama seperti versi Apps Script.
(function (root) {
  const API = "https://www.googleapis.com/drive/v3/files";
  const UP = "https://www.googleapis.com/upload/drive/v3/files";
  const FOLDER = "application/vnd.google-apps.folder";
  const NOTE = "catatan.json";

  // sama dengan folder_name() di work.rs
  const code = id => [...id].slice(-4).join("");
  function folderName(name, id) {
    let t = [...String(name || "")].map(c => (c < " " || '<>:"/\\|?*'.includes(c) ? " " : c)).join("");
    t = [...t.split(/\s+/).filter(Boolean).join(" ")].slice(0, 60).join("").replace(/^[. ]+|[. ]+$/g, "");
    return (t || "Tanpa nama") + " · " + code(id);
  }
  const validId = s => typeof s === "string" && /^[A-Za-z0-9_-]{1,60}$/.test(s);
  const q = s => "'" + String(s).replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";

  function create(opts) {
    const fetchFn = opts.fetch || root.fetch.bind(root);
    const token = opts.token; // async () => kunci akses Google
    const today = opts.today || (() => new Date().toISOString().slice(0, 10));
    let rootId = null;
    const notes = {}; // id catatan → { folder, file (id catatan.json), md5, path: {jalur relatif → id file} }
    const pending = {}; // id gambar → dataURL yang belum diunggah
    const seen = {}; // id file catatan.json → {md5, v}: yang tidak berubah tidak diunduh ulang
    const known = {}; // id gambar → {file, rev}: halaman tidak tahu nama file yang dipilih di sini, jadi diingat

    async function req(method, url, body, type) {
      const h = { Authorization: "Bearer " + (await token()) };
      if (type) h["Content-Type"] = type;
      const r = await fetchFn(url, { method, headers: h, body });
      if (r.status === 401) throw Object.assign(new Error("login"), { login: true });
      if (!r.ok) {
        let m = "Google " + r.status;
        try { m += ": " + (await r.json()).error.message; } catch (e) {}
        throw new Error(m);
      }
      return r;
    }
    const json = async (...a) => (await req(...a)).json();

    async function folder(name, parent) {
      const v = await json("GET", API + "?" + new URLSearchParams({ q: `name=${q(name)} and mimeType='${FOLDER}' and ${q(parent)} in parents and trashed=false`, fields: "files(id)", spaces: "drive" }));
      if (v.files && v.files[0]) return v.files[0].id;
      return (await json("POST", API + "?fields=id", JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }), "application/json")).id;
    }
    async function root_() {
      if (!rootId) rootId = await folder("Jurnal", await folder("000. Assistant", "root"));
      return rootId;
    }

    async function upload(name, parent, id, blob, type) {
      if (id) return json("PATCH", `${UP}/${id}?uploadType=media&fields=id,md5Checksum`, blob, type);
      const b = "jurnal" + Math.random().toString(36).slice(2);
      const meta = JSON.stringify({ name, parents: [parent] });
      const body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n`, blob, `\r\n--${b}--`]);
      return json("POST", `${UP}?uploadType=multipart&fields=id,md5Checksum`, body, `multipart/related; boundary=${b}`);
    }

    /// Semua catatan: [{id, data}] dan peta jalur file tiap catatan.
    async function load() {
      const top = await root_();
      const items = [];
      let page = "";
      do {
        const v = await json("GET", API + "?" + new URLSearchParams({ q: "trashed=false", fields: "nextPageToken,files(id,name,mimeType,parents,md5Checksum)", pageSize: "1000", spaces: "drive", ...(page ? { pageToken: page } : {}) }));
        items.push(...(v.files || []));
        page = v.nextPageToken || "";
      } while (page);
      const byId = Object.fromEntries(items.map(f => [f.id, f]));
      const pathOf = f => {
        const parts = [f.name];
        let cur = f.parents && f.parents[0];
        for (let i = 0; i < 20 && cur; i++) {
          if (cur === top) return parts.reverse();
          const p = byId[cur];
          if (!p) return null;
          parts.push(p.name);
          cur = p.parents && p.parents[0];
        }
        return null;
      };
      const dirs = {}; // nama folder catatan → { folder, files }
      for (const f of items) {
        const p = pathOf(f);
        if (!p) continue;
        if (p.length === 1 && f.mimeType === FOLDER) (dirs[p[0]] ||= { files: {} }).folder = f.id;
        else if (p.length > 1 && f.mimeType !== FOLDER) (dirs[p[0]] ||= { files: {} }).files[p.slice(1).join("/")] = f;
        else if (p.length > 1) (dirs[p[0]] ||= { files: {} }).files[p.slice(1).join("/") + "/"] = f; // subfolder (gambar/)
      }
      const out = [];
      for (const k in notes) delete notes[k];
      await Promise.all(Object.values(dirs).filter(d => d.folder && d.files[NOTE]).map(async d => {
        const f = d.files[NOTE];
        let v;
        if (seen[f.id] && seen[f.id].md5 === f.md5Checksum) v = structuredClone(seen[f.id].v);
        else {
          try { v = await (await req("GET", `${API}/${f.id}?alt=media`)).json(); } catch (e) { if (e.login) throw e; return; }
          seen[f.id] = { md5: f.md5Checksum, v: structuredClone(v) };
        }
        if (!v || typeof v !== "object" || !validId(v.id)) return;
        for (const m of v.media || []) if (m && m.id && m.file) known[m.id] = { file: m.file, rev: m.rev };
        notes[v.id] = { folder: d.folder, file: f.id, md5: f.md5Checksum, files: Object.fromEntries(Object.entries(d.files).map(([k, x]) => [k, x.id])), name: v.name };
        out.push({ id: v.id, data: v });
      }));
      return out;
    }

    function nextName(n, kind, ext) {
      const day = today();
      for (let i = 1; ; i++) {
        const base = `gambar/${day} ${kind} ${i}.`;
        if (!Object.keys(n.files).some(k => k.startsWith(base))) return base + ext;
      }
    }

    /// Simpan satu catatan. Hasil: {copy: id} kalau versi di Drive sudah berubah (catatan kita jadi salinan).
    async function save(id, d) {
      const top = await root_();
      let n = notes[id];
      if (n) {
        const now = await json("GET", `${API}/${n.file}?fields=md5Checksum,trashed`);
        if (now.trashed) n = null;
        else if (now.md5Checksum !== n.md5) {
          // diubah di laptop sejak dibuka di HP: dua-duanya disimpan
          const copy = "h" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
          await save(copy, { ...d, name: (d.name || "Tanpa nama") + " (dari HP)" });
          return { copy };
        }
      }
      if (!n) {
        n = notes[id] = { folder: (await json("POST", API + "?fields=id", JSON.stringify({ name: folderName(d.name, id), mimeType: FOLDER, parents: [top] }), "application/json")).id, file: "", md5: "", files: {} };
      } else if (folderName(d.name, id) !== folderName(n.name, id)) {
        await json("PATCH", `${API}/${n.folder}?fields=id`, JSON.stringify({ name: folderName(d.name, id) }), "application/json");
      }
      n.name = d.name;
      const media = (d.media || []).map(m => ({ ...m }));
      for (const m of media) {
        if (!m.file && known[m.id]) Object.assign(m, known[m.id]);
        const data = pending[m.id];
        if (m.file || !data) continue;
        const type = data.slice(5, data.indexOf(";"));
        const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
        const rel = nextName(n, type === "image/png" ? "tulisan" : "foto", ext);
        if (!n.files["gambar/"]) n.files["gambar/"] = (await json("POST", API + "?fields=id", JSON.stringify({ name: "gambar", mimeType: FOLDER, parents: [n.folder] }), "application/json")).id;
        const bin = Uint8Array.from(atob(data.slice(data.indexOf(",") + 1)), c => c.charCodeAt(0));
        const r = await upload(rel.slice(7), n.files["gambar/"], "", new Blob([bin], { type }), type);
        n.files[rel] = r.id;
        m.file = rel;
        m.rev = Date.now();
        known[m.id] = { file: rel, rev: m.rev };
        delete pending[m.id];
      }
      const body = JSON.stringify({ ...d, id, media }, null, 2);
      const r = await upload(NOTE, n.folder, n.file, new Blob([body], { type: "application/json" }), "application/json");
      n.file = r.id;
      n.md5 = r.md5Checksum;
      n.files[NOTE] = r.id;
      return { media };
    }

    /// Hapus catatan: foldernya ke Trash Google Drive (30 hari).
    async function remove(id) {
      const n = notes[id];
      if (!n) return;
      await json("PATCH", `${API}/${n.folder}?fields=id`, JSON.stringify({ trashed: true }), "application/json");
      delete notes[id];
    }

    /// Isi gambar sebagai dataURL; `media` = daftar media catatan yang sedang dibuka.
    async function pictures(ids, mediaOf) {
      const out = {};
      await Promise.all(ids.map(async gid => {
        if (pending[gid]) return (out[gid] = pending[gid]);
        const hit = mediaOf(gid);
        if (!hit) return;
        const file = hit.media.file || (known[gid] && known[gid].file);
        const n = notes[hit.job], fid = n && file && n.files[file];
        if (!fid) return;
        const r = await req("GET", `${API}/${fid}?alt=media`);
        const b = new Uint8Array(await (await r.blob()).arrayBuffer());
        let s = "";
        for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
        const ext = file.split(".").pop().toLowerCase();
        out[gid] = `data:image/${ext === "png" ? "png" : ext === "webp" ? "webp" : "jpeg"};base64,` + btoa(s);
      }));
      return out;
    }

    return { load, save, remove, pictures, keep: (id, data) => (pending[id] = data), notes, folderName };
  }

  root.JurnalDrive = { create, folderName, validId };
})(typeof window !== "undefined" ? window : globalThis);
