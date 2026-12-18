export function getElement<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

export function setText(id: string, value: string) {
  getElement(id).textContent = value;
}
