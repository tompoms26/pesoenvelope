// Shared props para sa amount / number inputs: madaling palitan ang laman sa mobile / CP.
// - onFocus: napipili ang buong laman (hal. 0 o default), kaya tuloy-tuloy na ang type, walang backspace.
//   Gumagamit ng setTimeout dahil binabawi ng ilang mobile browser ang selection kapag sabay sa tap.
// - onWheel: hindi nagbabago ang halaga kapag nag-scroll sa ibabaw ng focused na input.
// Ang inputMode / zero-guard ay nasa bawat input at sa logic, kaya hindi ito ginagalaw dito.
export const numericInputProps = {
  onFocus: (e) => {
    const el = e.currentTarget;
    setTimeout(() => {
      try {
        el.select();
      } catch {
        /* ang ilang input type ay walang select(): ok lang */
      }
    }, 0);
  },
  onWheel: (e) => e.currentTarget.blur(),
};
