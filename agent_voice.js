/* LaLePro v0.3.1: local speech helper for chat components. No network or chat calls. */
function createAgentVoice(host, report = () => {}) {
  let synth, current = null;
  try { synth = host.speechSynthesis; } catch (_) {}
  const supported = !!synth && typeof host.SpeechSynthesisUtterance === 'function';
  function stop() {
    current = null;
    if (supported) { try { synth.cancel(); } catch (_) {} }
  }
  function speak(text, locale = 'es-ES', rate = 0.85) {
    stop();
    if (!supported) { report('Синтез речи недоступен.'); return false; }
    if (typeof text !== 'string' || !text.trim()) return false;
    try {
      const u = new host.SpeechSynthesisUtterance(text);
      u.lang = locale;
      u.rate = Number.isFinite(rate) ? Math.min(1.5, Math.max(0.5, rate)) : 0.85;
      const normalize = s => s.toLowerCase().replace(/_/g, '-');
      const voice = synth.getVoices().find(v => normalize(v.lang) === normalize(locale));
      if (voice) u.voice = voice;
      current = u;
      u.onstart = () => { if (current === u) report(voice ? 'Воспроизведение: ' + voice.name : 'Воспроизведение: системный голос, запрошен ' + locale); };
      u.onend = () => { if (current === u) { current = null; report('Синтез завершён.'); } };
      u.onerror = e => { if (current === u) { current = null; report('Ошибка звука: ' + e.error); } };
      report('Запуск звука…');
      synth.speak(u);
      return true;
    } catch (e) { current = null; report('Ошибка звука: ' + e.message); return false; }
  }
  return {supported, speak, stop};
}
if (typeof module !== 'undefined') module.exports = {createAgentVoice};
