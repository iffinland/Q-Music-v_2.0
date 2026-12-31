import defaultCover from '../../assets/default-cover.webp';
import { coverResource, isEarBumpIdentifier } from '../../utils/mediaOrigin';
import { Box, Skeleton } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { useQdnResource } from '../../hooks/useQdnResource';
import { ImageLightbox } from './ImageLightbox';

interface ArtworkThumbProps {
  kind: 'song' | 'playlist';
  publisher: string;
  identifier: string;
  title: string;
  size?: number;
  radius?: number;
  fluid?: boolean;
  interactive?: boolean;
}

export const ArtworkThumb = ({
  kind,
  publisher,
  identifier,
  title,
  size = 72,
  radius = 2,
  fluid = false,
  interactive = true,
}: ArtworkThumbProps) => {
  const embeddedPlaylistCover =
    kind === 'playlist' && isEarBumpIdentifier(identifier);
  const cover = coverResource(identifier);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const {
    url: artworkUrl,
    isLoading,
    onLoad,
    onError,
  } = useQdnResource({
    service: cover.service,
    name: publisher,
    identifier: cover.identifier,
    enabled: isVisible && !embeddedPlaylistCover,
    timeoutMs: 30_000,
  });

  useEffect(() => {
    const node = hostRef.current;
    if (!node) return;

    if (typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      {
        rootMargin: '180px',
      }
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, []);

  const width = fluid ? '100%' : size;
  const height = fluid ? '100%' : size;

  if (!isVisible || isLoading) {
    return (
      <Box ref={hostRef} sx={{ width, height }}>
        <Skeleton variant="rounded" width={width} height={height} />
      </Box>
    );
  }

  if (artworkUrl) {
    const image = (open?: () => void) => (
      <Box
        ref={hostRef}
        component="img"
        src={artworkUrl}
        alt={title}
        loading="lazy"
        decoding="async"
        onLoad={onLoad}
        onError={onError}
        onClick={open}
        sx={{
          width,
          height,
          objectFit: 'cover',
          borderRadius: radius,
          display: 'block',
          flexShrink: 0,
          cursor: open ? 'zoom-in' : 'inherit',
        }}
      />
    );
    return interactive ? (
      <ImageLightbox src={artworkUrl} alt={title}>
        {({ open }) => image(open)}
      </ImageLightbox>
    ) : (
      image()
    );
  }

  return (
    <Box
      ref={hostRef}
      component="img"
      src={defaultCover}
      alt=""
      data-default-cover
      sx={{
        width,
        height,
        objectFit: 'contain',
        borderRadius: radius,
        border: '1px solid',
        borderColor: 'divider',
        display: 'block',
        flexShrink: 0,
        background: 'var(--qm-thumb-bg)',
      }}
    />
  );
};
