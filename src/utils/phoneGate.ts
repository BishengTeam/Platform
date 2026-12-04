type PhoneGateListener = (message: string) => void

const listeners = new Set<PhoneGateListener>()

export function requestPhoneGate(message: string): void {
  listeners.forEach(listener => listener(message))
}

export function subscribePhoneGate(listener: PhoneGateListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
