-- Адреса Base58 и пути URL чувствительны к регистру.
UPDATE "Entity"
SET "normalized" = trim("value")
WHERE "kind" = 'URL'
   OR ("kind" = 'CRYPTO_WALLET' AND trim("value") !~* '^0x[0-9a-f]{40}$');
