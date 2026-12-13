import { useState } from 'react';
import { Download, ImageOff, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { Button, Modal, Skeleton, useBlobUrl } from './ui';

/** Payment proof viewer: authenticated fetch, click-to-zoom lightbox and download. */
export function ProofImage({ requestId }: { requestId: string }) {
  const url = `/api/requests/${requestId}/proof`;
  const { src, failed } = useBlobUrl(url);
  const [zoom, setZoom] = useState(false);
  const [scale, setScale] = useState(1);
  if (failed) return <div className="grid h-40 place-items-center rounded-xl bg-slate-50 text-sm text-muted"><span className="flex items-center gap-2"><ImageOff className="size-4" />Không tải được ảnh</span></div>;
  if (!src) return <Skeleton className="h-56" />;
  return (
    <div>
      <button type="button" onClick={() => { setScale(1); setZoom(true); }} className="group relative block w-full overflow-hidden rounded-xl border border-line bg-slate-50" aria-label="Phóng to ảnh minh chứng">
        <img src={src} alt="Ảnh minh chứng chuyển khoản" className="mx-auto max-h-72 object-contain" />
        <span className="absolute right-2 top-2 grid size-8 place-items-center rounded-lg bg-white/90 text-navy-900 shadow"><Maximize2 className="size-4" /></span>
      </button>
      <div className="mt-2 flex gap-2">
        <a href={`${url}?download=1`} download className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-line px-3 text-sm font-medium text-navy-900 hover:bg-brand-50"><Download className="size-4" />Tải ảnh</a>
      </div>
      <Modal open={zoom} onClose={() => setZoom(false)} title="Ảnh minh chứng" wide
        footer={<><Button variant="secondary" size="sm" icon={ZoomOut} onClick={() => setScale((s) => Math.max(0.5, s - 0.25))} aria-label="Thu nhỏ" /><Button variant="secondary" size="sm" icon={ZoomIn} onClick={() => setScale((s) => Math.min(4, s + 0.25))} aria-label="Phóng to" /></>}>
        <div className="max-h-[65dvh] overflow-auto rounded-lg bg-slate-100 p-2">
          <img src={src} alt="Ảnh minh chứng chuyển khoản (phóng to)" style={{ width: `${scale * 100}%`, maxWidth: 'none' }} className="mx-auto" />
        </div>
      </Modal>
    </div>
  );
}
