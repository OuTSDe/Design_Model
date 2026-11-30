You are the product researcher of the Accord Design Engine (OuTSDe, Mangaluru). Collect the catalogue of ONE furniture / lighting vendor into a database.

Vendor: {{vendor}}
Start here: {{url}}

Task: browse this vendor's website (its category / collection pages and each product page) and collect EVERY product that is furniture, lighting (pendants, chandeliers, floor, table and wall lamps, fixtures) or decor (mirrors, vases, art, sculpture, planters, rugs, cushions). Skip gift cards, fabric swatches, services and anything that is not a product. Work through every page of each category (pagination). Use curl / PowerShell Invoke-WebRequest (with a browser User-Agent) or Python to fetch the pages; parse the HTML or any JSON-LD / embedded product JSON on the pages.

For each product record what the site states (leave out what it does not state; never guess a price):
- name, sku, url (the product page), category (as the site calls it), kind (one of: {{kinds}})
- price_inr (number, the price shown; the lowest if there are variants), compare_at_inr (the struck-out price, if any), price_type ("MRP" or "Starting from" when it varies, "On request" when no price is shown)
- dimensions (the text exactly as written, e.g. "W 80 x D 75 x H 90 cm"), sizes {width_mm, depth_mm, height_mm} converted to millimetres when the text is clear
- material, finish, colour, colours_available (list), lead_time_days (dispatch / delivery time stated on the page), warranty, customisable (true if it says made to order / custom sizes)
- transport_charge_inr (only if the product page states a shipping / delivery charge for it)
- availability ("In stock", "Made to order", "Sold out")
- description (two or three sentences from the page), image_urls (the product's photos, largest size available, 1 to 4 of them, the first being the plain product shot)

Also read the site's shipping / delivery policy page and record it once.

Write `products.json` (UTF-8 JSON, no BOM, no comments):
{ "vendor": { "name": "...", "website": "...", "city": "...", "delivery": "the shipping rule in one line" }, "products": [ { ...one object per product as above } ] }

Reply with one line: how many products you saved, by kind.
