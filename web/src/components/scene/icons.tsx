// The fixed set of icon names lesson content may use, kept to those that lessons do use: every one here is sent to every learner.
// core/domain has no opinion on icons; the lesson checks compare names with this list.

import {
  Banknote, Briefcase, Building2, Car, ChartLine, Coins, Dices, Factory, Gem, Hammer, Hand, Home, Hospital, Landmark, Laptop, Lightbulb,
  Lock, Megaphone, Palette, Plane, Rocket, Scale, Search, Shield, ShoppingBag, Sprout, Store, TrendingDown, TrendingUp, TriangleAlert, Truck, User,
  Users, Wallet, Wrench, Zap, type LucideIcon,
} from "lucide-react";

export const SCENE_ICONS = {
  alert: TriangleAlert, art: Palette, bag: ShoppingBag, bank: Landmark, briefcase: Briefcase, building: Building2, car: Car, chart: ChartLine,
  clinic: Hospital, coins: Coins, cash: Banknote, dice: Dices, down: TrendingDown, factory: Factory, gem: Gem, hammer: Hammer, hand: Hand,
  home: Home, idea: Lightbulb, laptop: Laptop, lock: Lock, people: Users, person: User, plane: Plane, rocket: Rocket, scale: Scale, search: Search,
  shield: Shield, shop: Store, shout: Megaphone, sprout: Sprout, truck: Truck, up: TrendingUp, wallet: Wallet, wrench: Wrench, zap: Zap,
} satisfies Record<string, LucideIcon>;

export function SceneIcon({ name, size = 24 }: { name: string; size?: number }) {
  const Icon = (SCENE_ICONS as Record<string, LucideIcon | undefined>)[name];
  return Icon ? <Icon size={size} strokeWidth={1.9} aria-hidden="true" /> : null;
}
