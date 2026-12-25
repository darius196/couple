// Aufnehmen, Abspielen und Vorlesen im Browser
const TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']; // mp4 zuerst: spielt überall
const MIC = { NotAllowedError: 'DUO darf das Mikrofon nicht benutzen. Erlaube es in den Einstellungen deines Geräts und versuch es noch mal.', NotFoundError: 'Kein Mikrofon gefunden.', NotReadableError: 'Das Mikrofon ist gerade belegt.' };
export const canRecord = () => !!(navigator.mediaDevices?.getUserMedia && globalThis.MediaRecorder);
let player = null;
export const hush = () => { player?.pause(); player = null; globalThis.speechSynthesis?.cancel(); };

export async function startRecording() { // -> { stop() -> {blob, secs}, cancel() }
  if (!canRecord()) throw new Error('Dieser Browser kann nicht aufnehmen. Nimm eine Sprachmemo auf und wähl sie als Datei aus.');
  hush();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) { throw new Error(MIC[e.name] || 'Die Aufnahme startet nicht. Schließ DUO ganz und öffne es neu, oder nimm es in Safari auf.'); }
  const free = () => stream.getTracks().forEach(t => t.stop()); // Mikrofon immer sofort freigeben, sonst wird iOS leise
  try {
    const type = TYPES.find(t => MediaRecorder.isTypeSupported?.(t)), rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48000 }), parts = [], from = Date.now();
    rec.ondataavailable = e => e.data.size && parts.push(e.data);
    const ended = new Promise((ok, no) => { rec.onstop = ok; rec.onerror = () => no(new Error('Die Aufnahme ist abgebrochen.')); });
    ended.catch(() => {}); rec.start();
    return {
      async stop() {
        const secs = Math.round((Date.now() - from) / 100) / 10;
        if (rec.state !== 'inactive') rec.stop();
        try { await ended; } finally { free(); }
        const blob = new Blob(parts, { type: (rec.mimeType || type || 'audio/mp4').split(';')[0] });
        if (blob.size < 200) throw new Error('Es wurde nichts aufgenommen. Schließ DUO ganz, öffne es neu und versuch es noch mal.');
        return { blob, secs };
      },
      cancel() { try { rec.state !== 'inactive' && rec.stop(); } catch { /* schon zu Ende */ } free(); },
    };
  } catch (e) { free(); throw new Error('Die Aufnahme startet nicht. Schließ DUO ganz und öffne es neu, oder nimm es in Safari auf.'); }
}
export async function play(blob, rate = 1) { // endet mit dem Ton
  hush();
  const url = URL.createObjectURL(blob), a = player = new Audio(url); a.preservesPitch = true; a.playbackRate = rate;
  try { await new Promise((ok, no) => { a.onended = a.onpause = ok; a.onerror = () => no(new Error('Diese Aufnahme lässt sich hier nicht abspielen.')); a.play().catch(e => e.name === 'AbortError' ? ok() : no(e.name === 'NotAllowedError' ? new Error('Tipp noch einmal auf Anhören.') : e)); }); }
  finally { URL.revokeObjectURL(url); }
}
// Rumänische Stimme des Geräts
export const voice = () => { const v = (globalThis.speechSynthesis?.getVoices() || []).filter(x => /^ro\b/i.test(x.lang)); return v.find(x => /enhanced|premium|erweitert/i.test(x.name)) || v[0] || null; };
export const onVoices = fn => { const s = globalThis.speechSynthesis; s?.addEventListener?.('voiceschanged', fn); return () => s?.removeEventListener?.('voiceschanged', fn); };
export function say(text, rate = 1) {
  hush();
  const v = voice(); if (!v) return Promise.reject(new Error('Auf diesem Gerät fehlt eine rumänische Stimme.'));
  return new Promise(ok => { const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.rate = rate; u.onend = u.onerror = () => ok(); speechSynthesis.speak(u); });
}
