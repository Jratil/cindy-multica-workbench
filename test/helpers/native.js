// A browser's own functions insist on being called as the window's. Kept on another object and called from there they throw
// "Illegal invocation"; Node's do not mind. Imported, this module has Node's do as a browser's, so that a test notices.
const NAMES = ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask', 'fetch'];

/** `fn` as a function of the window `home()`. */
export function native(fn, home = () => globalThis) {
  const own = function (...args) {
    if (this !== undefined && this !== home()) throw new TypeError('Illegal invocation');
    return Reflect.apply(fn, undefined, args);
  };
  return Object.defineProperties(own, Object.getOwnPropertyDescriptors(fn));
}

for (const name of NAMES) globalThis[name] = native(globalThis[name]);
