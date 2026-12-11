// Native modal dialogs keep keyboard focus inside the prompt and restore it on close.
export function appDialog(message: string, confirmAction = false): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog')
    dialog.className = 'app-dialog'
    dialog.setAttribute('aria-label', message)
    const text = document.createElement('p')
    text.textContent = message
    const actions = document.createElement('form')
    actions.method = 'dialog'
    for (const label of confirmAction ? ['Cancel', 'Confirm'] : ['OK']) {
      const button = document.createElement('button')
      button.textContent = label
      button.value = label
      actions.append(button)
    }
    dialog.append(text, actions)
    document.body.append(dialog)
    dialog.addEventListener('close', () => {
      dialog.remove()
      resolve(['Confirm', 'OK'].includes(dialog.returnValue))
    }, { once: true })
    dialog.showModal()
  })
}
