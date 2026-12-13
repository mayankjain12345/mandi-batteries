# Image testing rules (listing photos and the assistant)

- Accepted MIME types for the model: `image/jpeg`, `image/png`, `image/webp` only. Transcode SVG/BMP/HEIC first.
- For animated images (GIF/APNG/animated WEBP), use frame 1 only.
- Resize before encoding. Avoid multi-MB base64 payloads.
- Do not send blank or solid-colour images. Use a real photo, for example `/app/backend/sample_images/lead_acid_inverter.jpg`.
- The app re-encodes every upload to JPEG (max 1600 px) and sends at most 1024 px copies to the model.
