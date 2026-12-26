// Positions to practise, and the day each one comes back. Solve one and it stays away longer. Miss it and it's back tomorrow.
const GAPS = [1, 3, 7, 16, 35, 90];
export const today = (now = new Date()) => Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5);

export class Memory {
  /** @param {{ read: () => object, write: (cards: object) => void }} store cards by id */
  constructor(store, day = today) { this.store = store; this.day = day; }

  get cards() { return Object.values(this.store.read()); }
  due(ids) { return this.cards.filter((c) => c.due <= this.day() && (!ids || ids.includes(c.id))).sort((a, b) => a.due - b.due); }

  /** Adding a card again makes it due again. A lesson adds its own cards once. */
  add(card, { again = true } = {}) {
    const cards = this.store.read();
    if (cards[card.id] && !again) return;
    this.store.write({ ...cards, [card.id]: { ...card, wins: 0, due: this.day() } });
  }
  /** `clean` means solved with no slip and no help. */
  answer(id, clean) {
    const cards = this.store.read(), card = cards[id], wins = clean ? card.wins + 1 : 0;
    const due = this.day() + (clean ? GAPS[Math.min(wins, GAPS.length) - 1] : 1);
    this.store.write({ ...cards, [id]: { ...card, wins, due } });
    return due - this.day();
  }
}
