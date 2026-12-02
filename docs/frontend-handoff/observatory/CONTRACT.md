# Observatory frontend contract (derived)

This is derived from the issue #54 transcription, not an import of the original archive. The archive was not available on the runner. The earlier Day Use bundle handoff is historical and does not describe the independent product.

`GET /observatory` returns a singleton in the standard envelope; `data: null` means inactive or unpriced. A valid object is active, has `product_type: observatory`, `has_subtypes: false`, and an explicit price and currency. No availability or subtype endpoint is specified.

`POST /bookings` accepts exactly `product_type`, `visit_date`, `guests`, `guest_name`, `guest_email`, and `guest_phone`. The server calculates the total. Payment uses the existing `/bookings/{reference}/pay` endpoint and booking status and credential use the existing shared endpoints. The public show response omits guest PII. The visit day is `valid_from` when `visit_date` is null, and one booking-level credential represents the booking.

The transcription gives an example of USD while another instruction mentions EGP. Currency and amount require independent PO/backend confirmation before sales activation. Do not hardcode or relabel currency, make production test bookings, or enable sales based on this document.
