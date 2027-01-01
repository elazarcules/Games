// =====================================================================================
// device.js : decides, before anything is built, how much this device is asked to do.
//   LITE (every iPhone, iPad and Android): simple models, one drawing pass straight to the screen, one small shadow map,
//   no photographed textures. The full picture is for computers, or for whoever adds ?q=high to the address.
// =====================================================================================
const q = new URLSearchParams(location.search).get('q'), ua = navigator.userAgent; let hd = null; try { hd = localStorage.getItem('tractorHD'); } catch (e) { }
export const MOBILE = /iPad|iPhone|iPod|Android/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 0); // an iPad says that it is a Mac
export const LITE = q === 'low' ? true : q === 'high' ? false : hd !== null ? hd !== '1' : MOBILE || (navigator.deviceMemory || 8) <= 4;
// If the page died while a track was on screen, the next visit starts lower: the full picture turns itself off, and the light one starts at a smaller size
let died = false; try { died = sessionStorage.getItem('tractorRun') === '1'; if (died && !LITE) { localStorage.setItem('tractorHD', '0'); sessionStorage.removeItem('tractorRun'); location.reload(); } } catch (e) { }
export const DIED = died;
export const running = v => { try { v ? sessionStorage.setItem('tractorRun', '1') : sessionStorage.removeItem('tractorRun'); } catch (e) { } };
addEventListener('pagehide', () => running(false));
