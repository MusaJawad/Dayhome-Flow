import { useEffect, useRef, useState } from "react";

type Props = { name: string; label: string; width: number; height: number };

/** A silent, looping screen recording. It only plays while on screen. */
function DemoVideo({ name, label, width, height }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const wantsMotion = useRef(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && wantsMotion.current) void video.play().catch(() => {});
        else video.pause();
      },
      { threshold: 0.35 }
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  const toggle = () => {
    const video = ref.current;
    if (!video) return;
    wantsMotion.current = video.paused;
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  };

  return (
    <div className="clip">
      <video
        ref={ref}
        width={width}
        height={height}
        poster={`/demos/${name}.jpg`}
        aria-label={label}
        muted
        loop
        playsInline
        preload="none"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      >
        <source src={`/demos/${name}.mp4`} type="video/mp4" />
      </video>
      <button type="button" className="clip-toggle" aria-label={`${isPlaying ? "Pause" : "Play"}: ${label}`} onClick={toggle}>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d={isPlaying ? "M6 4h3v12H6zM11 4h3v12h-3z" : "M6 3.500v13l11-6.500z"} />
        </svg>
      </button>
    </div>
  );
}

export default DemoVideo;
