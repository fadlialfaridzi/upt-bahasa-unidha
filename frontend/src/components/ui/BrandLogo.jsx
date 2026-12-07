import logoUptBahasa from '../../assets/logo-upt-bahasa.svg';

export default function BrandLogo({ size = 36, alt = 'Logo UPT Bahasa UNIDHA' }) {
  return (
    <img
      src={logoUptBahasa}
      alt={alt}
      width={size}
      height={size}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.25),
        display: 'block',
        flexShrink: 0,
        objectFit: 'contain',
      }}
    />
  );
}
