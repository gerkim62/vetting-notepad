/**
 * Runs as part of View 360's own page, because only there its router can be reached. It opens Home as View 360 does
 * itself, without loading everything again. It is only asked to by swap.ts, after the agent clicked Home in the notepad.
 * It imports nothing, so that it stays one small file. The name of the event is also in swap.ts.
 */
document.addEventListener('vpad-go-home', () => {
  const page: { next?: { router?: { push?: (path: string) => void } } } & Window = window;
  page.next?.router?.push?.('/home');
});
