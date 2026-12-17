const items = [
  { name: 'Trail mug', price: 1800, quantity: 2 },
  { name: 'Coffee beans', price: 1400, quantity: 1 },
]
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

function renderSummary() {
  const rows = items.map(item => [item.name + ' × ' + item.quantity, money.format(item.price * item.quantity / 100)])
  const { subtotal, shipping, total } = totalFor(items)
  rows.push(['Subtotal', money.format(subtotal / 100)])
  rows.push(['Shipping', shipping ? money.format(shipping / 100) : 'Free'])
  rows.push(['Total', money.format(total / 100)])
  document.querySelector('dl').replaceChildren(...rows.flatMap(([term, value]) => {
    const name = document.createElement('dt')
    const amount = document.createElement('dd')
    name.textContent = term
    amount.textContent = value
    return [name, amount]
  }))
}

renderSummary()
