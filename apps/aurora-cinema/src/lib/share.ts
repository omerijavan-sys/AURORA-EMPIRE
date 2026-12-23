/** Opens the phone's share sheet, or copies the link. 'manual' means neither worked and the link should be shown. */
export async function shareLink(title: string, url: string): Promise<'shared' | 'copied' | 'manual'> {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title, url }); return 'shared' } catch (e) {
      if ((e as Error).name === 'AbortError') return 'shared'
    }
  }
  try { await navigator.clipboard.writeText(url); return 'copied' } catch { /* Android WebView may refuse; try a selected text area */ }
  const area = document.createElement('textarea')
  area.value = url
  area.setAttribute('readonly', '')
  area.style.cssText = 'position:fixed;opacity:0'
  document.body.appendChild(area)
  area.select()
  const ok = document.execCommand('copy')
  area.remove()
  return ok ? 'copied' : 'manual'
}
