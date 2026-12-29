const FAQS: { q: string; a: string }[] = [
  {
    q: 'Are my photos uploaded anywhere?',
    a: 'No. Files are read directly from your device and every step — thumbnail generation, hashing, scene classification, similarity grouping and export — runs in your browser. The app ships without an upload endpoint or analytics.',
  },
  {
    q: 'Do I need an account?',
    a: 'No account, email or sign-in is required. Everything happens in the current browser tab; when you close it, the session state is gone. Your original files are never changed.',
  },
  {
    q: 'How does the AI know what is in my photos?',
    a: 'Converged runs a quantised CLIP ViT-B/32 vision encoder locally via ONNX Runtime Web (WASM). Each thumbnail becomes a 512-dimensional embedding that is compared against 22 precomputed category descriptions. There are no per-user labels, no face recognition and no identity matching.',
  },
  {
    q: 'How accurate is the classification?',
    a: 'It is a general-purpose zero-shot model, not a guarantee. Clear scenes such as sunsets, food, pets or city streets are usually recognised well. Ambiguous, dark or unusual photos are deliberately routed to Needs Review instead of being forced into a category, and you can move any photo by hand.',
  },
  {
    q: 'What is the first-run model download?',
    a: 'The vision encoder is about 89 MB (quantised). It is fetched once from this site, cached by your browser, and then reused. Scene classification itself runs locally — no photograph ever leaves your device to reach the model.',
  },
  {
    q: 'Which file formats are supported?',
    a: 'JPEG, PNG, WebP and AVIF are supported when your browser can decode them. HEIC/HEIF photos are usually not decodable by desktop browsers and are reported as skipped with a clear message; convert them to JPEG first.',
  },
  {
    q: 'How are duplicates and similar photos handled?',
    a: 'Byte-identical files are found with SHA-256. Near-duplicates such as bursts and edited copies are grouped using a 64-bit perceptual hash plus the CLIP embedding. Exact copies move to a Duplicates folder that is excluded from export by default, and you can change which copy is treated as the original. Similar groups can be reviewed and excluded from the export.',
  },
  {
    q: 'Will Converged change or delete my original files?',
    a: 'Never. Originals are opened read-only. Export builds a new organised copy: either a ZIP download or files written into a destination folder you pick explicitly. If you cancel a direct-folder export part-way, any files already written remain there for you to remove.',
  },
  {
    q: 'Can I export with original filenames or sequential names?',
    a: 'Yes. Export keeps original filenames by default and resolves collisions with “ (2)” suffixes, or you can switch to sequential names such as 0001.jpg inside each folder. Optional JPEG metadata stripping removes EXIF, XMP, IPTC and comments from exported JPEG copies while leaving compressed image data untouched.',
  },
  {
    q: 'What happens if WebGL or animation is turned off?',
    a: 'Sorting still works. The 3D black hole is an enhancement: without WebGL (or with reduced motion enabled), a flat orbital illustration is shown and processing runs without waiting for the cinematic timeline. You can also turn animation off in the workspace header at any time.',
  },
  {
    q: 'Is there a cloud vault or sync feature?',
    a: 'Not in this build. The architecture for an optional, end-to-end encrypted vault is documented, but it is intentionally disabled and no server exists. Converged is local-first only: your folders live in the tab until you export them.',
  },
];

export function Faq() {
  return (
    <section id="faq" className="section faq" aria-labelledby="faq-title">
      <div className="container faq__grid">
        <header className="faq__head">
          <p className="eyebrow">Questions, answered</p>
          <h2 id="faq-title" className="section-title">
            Everything you might be <em className="serif">wondering</em>.
          </h2>
          <p className="lede faq__lede">
            Straight answers about privacy, the model, formats and what Converged does — and does
            not — do with your photographs.
          </p>
        </header>

        <div className="faq__list">
          {FAQS.map((item, i) => (
            <details key={item.q} className="faq__item" name="faq">
              <summary className="faq__q">
                <span className="mono faq__n">{String(i + 1).padStart(2, '0')}</span>
                <span className="faq__q-text">{item.q}</span>
                <span className="faq__icon" aria-hidden="true" />
              </summary>
              <div className="faq__a">
                <p>{item.a}</p>
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
