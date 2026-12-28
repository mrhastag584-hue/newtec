import {
  Smartphone,
  Tablet,
  Laptop,
  Watch,
  Camera,
  BatteryCharging,
  Headphones,
  Tv,
  AirVent,
  Monitor,
} from 'lucide-react';

const ICON_MAP = {
  Smartphone,
  Tablet,
  Laptop,
  Watch,
  Camera,
  BatteryCharging,
  Headphones,
  Tv,
  AirVent,
  Monitor,
};

export default function CategoryIcon({ name, className = 'w-5 h-5', strokeWidth = 1.75 }) {
  const Icon = ICON_MAP[name] || Smartphone;
  return <Icon className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
}
