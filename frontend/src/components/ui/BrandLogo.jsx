import logoUnidha from '../../assets/logo-unidha.png';

export default function BrandLogo({ size = 36, alt = 'Logo UPT Bahasa UNIDHA' }) {
  return (
    <img
      src={logoUnidha}
      alt={alt}
      width={size}
      height={size}
      style={{
        width: size,
        height: size,
        display: 'block',
        flexShrink: 0,
        objectFit: 'contain',
      }}
    />
  );
}
