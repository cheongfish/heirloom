#!/bin/bash
# Create the demo shop repo in <work dir>: a bare origin with one commit on main, a clone on
# feat/free-shipping, and an empty HEIRLOOM_HOME. The spec is committed on main; the agent
# implements it and apply-approval deletes it at the end.
# usage: setup-shop.sh <work dir>
set -euo pipefail
W=${1:?usage: setup-shop.sh <work dir>}
HERE=$(cd "$(dirname "$0")" && pwd)
[ -e "$W/shop" ] && { echo "$W/shop exists; use a fresh work dir" >&2; exit 1; }
mkdir -p "$W"
W=$(cd "$W" && pwd)
SEED=$W/seed
mkdir -p "$SEED/src" "$SEED/test" "$SEED/docs/specs" "$W/hlhome" "$W/frames" "$W/intro" "$W/shots"

cat > "$SEED/package.json" <<'JSON'
{
  "name": "shop",
  "private": true,
  "type": "module",
  "scripts": { "test": "node --test" }
}
JSON
cat > "$SEED/src/shipping.mjs" <<'JS'
export const FREE_SHIPPING_MIN = 50_000;
export const SHIPPING_FEE = 3_000;

/** 주문 금액에 붙는 배송비 */
export function shippingFee(subtotal) {
  return subtotal > FREE_SHIPPING_MIN ? 0 : SHIPPING_FEE;
}
JS
cat > "$SEED/src/checkout.mjs" <<'JS'
import { shippingFee } from './shipping.mjs';

/** 장바구니 상품 금액을 더하고 배송비를 붙인 결제 금액 */
export function checkoutTotal(items) {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  return subtotal + shippingFee(subtotal);
}
JS
cat > "$SEED/test/checkout.test.mjs" <<'JS'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkoutTotal } from '../src/checkout.mjs';

test('적은 금액 주문은 배송비 3,000원', () => {
  assert.equal(checkoutTotal([{ price: 12_000, qty: 2 }]), 27_000);
});

test('큰 금액 주문은 무료 배송', () => {
  assert.equal(checkoutTotal([{ price: 30_000, qty: 2 }]), 60_000);
});
JS
cp "$HERE/free-shipping.md" "$SEED/docs/specs/free-shipping.md"
printf 'node_modules/\n' > "$SEED/.gitignore"

git -C "$SEED" init -q -b main
git -C "$SEED" add -A
git -C "$SEED" -c user.name=demo -c user.email=demo@example.com commit -qm "쇼핑몰 결제 금액 계산"
git init -q --bare -b main "$W/origin.git"
git -C "$SEED" push -q "$W/origin.git" main
rm -rf "$SEED"

git clone -q "$W/origin.git" "$W/shop"
git -C "$W/shop" config user.name demo
git -C "$W/shop" config user.email demo@example.com
git -C "$W/shop" checkout -qb feat/free-shipping

echo '{"schemaVersion":1,"dashboard":{"openBrowser":false}}' > "$W/hlhome/config.json"
echo "shop ready: $W/shop"
