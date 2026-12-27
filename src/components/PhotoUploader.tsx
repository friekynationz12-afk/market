import { useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, X } from 'lucide-react';
import { compressImageFile } from '../lib/imageUpload';

interface PhotoUploaderProps {
  images: string[];
  onChange: (next: string[]) => void;
  maxImages?: number;
  label?: string;
  helper?: string;
}

export function PhotoUploader({
  images,
  onChange,
  maxImages = 3,
  label = 'Product photos (optional)',
  helper = 'Upload up to 3 photos from your gallery or take a photo with your camera.',
}: PhotoUploaderProps) {
  const galleryRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remaining = Math.max(0, maxImages - images.length);
    if (remaining <= 0) {
      setError(`Maximum of ${maxImages} photos reached.`);
      return;
    }

    setError('');
    setProcessing(true);
    try {
      const selectedFiles = Array.from(fileList);
      const nextUrls: string[] = [];
      const failures: string[] = [];
      let skippedCount = 0;
      for (const file of selectedFiles) {
        if (nextUrls.length >= remaining) {
          skippedCount += 1;
          continue;
        }
        try {
          const compressed = await compressImageFile(file, {
            maxDimension: 720,
            quality: 0.72,
            maxDataUrlLength: 260000,
          });
          nextUrls.push(compressed);
        } catch (err) {
          failures.push(err instanceof Error ? err.message : 'Could not process image.');
        }
      }
      if (nextUrls.length > 0) onChange([...images, ...nextUrls].slice(0, maxImages));
      setError(
        failures.length > 0
          ? `${failures.join(' ')}${skippedCount > 0 ? ` Extra files were skipped because the limit is ${maxImages} photos.` : ''}`
          : skippedCount > 0
            ? `Only ${remaining} photo(s) could be added.`
            : '',
      );
    } finally {
      setProcessing(false);
      if (galleryRef.current) galleryRef.current.value = '';
      if (cameraRef.current) cameraRef.current.value = '';
    }
  };

  const removeAt = (idx: number) => {
    onChange(images.filter((_, i) => i !== idx));
  };

  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="block text-xs font-semibold text-slate-700">{label}</span>
        <span className="text-[11px] font-medium text-slate-400 tabular-nums">
          {images.length}/{maxImages}
        </span>
      </div>
      <p className="mt-0.5 text-[11px] text-slate-500">{helper}</p>

      <div className="mt-2 flex flex-wrap items-center gap-2.5">
        {images.map((src, i) => (
          <div
            key={`${i}-${src.slice(-16)}`}
            className="relative h-20 w-20 overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
          >
            <img
              src={src}
              alt={`Upload preview ${i + 1}`}
              className="h-full w-full object-cover"
            />
            {i === 0 && maxImages > 1 && (
              <span className="absolute bottom-1 left-1 rounded bg-slate-900/75 px-1.5 py-0.5 text-[9px] font-bold text-white">
                Cover
              </span>
            )}
            <button
              type="button"
              disabled={processing}
              onClick={() => removeAt(i)}
              aria-label={`Remove photo ${i + 1}`}
              className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-slate-900/75 text-white transition hover:bg-rose-600 disabled:opacity-50"
            >
              <X className="size-3" />
            </button>
          </div>
        ))}

        {images.length < maxImages && (
          <div className="flex gap-2">
            <button
              type="button"
              disabled={processing}
              onClick={() => galleryRef.current?.click()}
              className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-[10.5px] font-semibold text-slate-600 transition hover:border-brand hover:bg-brand/5 hover:text-brand disabled:opacity-60"
            >
              {processing ? (
                <Loader2 className="size-5 animate-spin text-brand" />
              ) : (
                <ImagePlus className="size-5" />
              )}
              Gallery
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={() => cameraRef.current?.click()}
              className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-[10.5px] font-semibold text-slate-600 transition hover:border-brand-orange hover:bg-orange-50 hover:text-brand-orange disabled:opacity-60"
            >
              <Camera className="size-5" />
              Camera
            </button>
          </div>
        )}
      </div>

      <input
        ref={galleryRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple={maxImages > 1}
        className="hidden"
        onChange={(e) => void handleFiles(e.target.files)}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="hidden"
        onChange={(e) => void handleFiles(e.target.files)}
      />

      {error && (
        <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}
