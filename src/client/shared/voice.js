// Tap-and-talk for a text box, using the browser's own speech recognition (Chrome, Edge and Safari). Nothing is sent to NextHour
// until the owner presses a button: the words only land in the box, where they can be fixed first.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canTalk = Boolean(Recognition);

/**
 * Wires `button` to fill `box`. While listening the button reads "Stop". `onText` runs after each change.
 * Returns a function that stops listening (call it when the box goes away).
 */
export function bindTalk(button, box, { onText = () => {}, onError = () => {} } = {}) {
  if (!Recognition) { button.hidden = true; return () => {}; }
  let recognition = null;
  const idle = button.innerHTML;
  const stop = () => { recognition?.stop(); };
  button.addEventListener('click', () => {
    if (recognition) { stop(); return; }
    recognition = new Recognition();
    recognition.lang = navigator.language || 'en-US';
    recognition.interimResults = true;
    recognition.continuous = true;
    const before = box.value.trim();
    recognition.onresult = event => {
      const heard = [...event.results].map(result => result[0].transcript).join(' ').trim();
      box.value = [before, heard].filter(Boolean).join(before.endsWith('.') || !before ? ' ' : '. ');
      onText();
    };
    recognition.onerror = event => { if (event.error !== 'no-speech' && event.error !== 'aborted') onError(event.error === 'not-allowed' ? 'Allow the microphone to talk, or type instead.' : 'Could not hear you. Type instead.'); };
    recognition.onend = () => { recognition = null; button.innerHTML = idle; button.setAttribute('aria-pressed', 'false'); };
    button.innerHTML = '<span aria-hidden="true">■</span> Stop';
    button.setAttribute('aria-pressed', 'true');
    recognition.start();
  });
  return stop;
}
