// Prompt-chip widget shared by both playground pages (index.html, agui.html).
export function mountSuggestionChips(
  container: HTMLElement,
  prompts: readonly string[],
  onPick: (prompt: string) => void,
  className?: string,
): void {
  container.replaceChildren(
    ...prompts.map((prompt) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      if (className) btn.className = className
      btn.textContent = prompt
      btn.addEventListener('click', () => onPick(prompt))
      return btn
    }),
  )
}
