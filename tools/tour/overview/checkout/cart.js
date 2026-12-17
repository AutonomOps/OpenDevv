const FREE_SHIPPING = 5000

function shippingFor(subtotal) {
  return subtotal > FREE_SHIPPING ? 0 : 499
}

function totalFor(items) {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  const shipping = shippingFor(subtotal)
  return { subtotal, shipping, total: subtotal + shipping }
}
