export type DayType = 'weekday' | 'saturday' | 'sunday';
export type Weather = 'clear' | 'rain' | 'snow';
export type Archetype = 'commercial' | 'leisure' | 'institutional' | 'residential';
export type ReportStatus = 'free' | 'full';

export interface LotInfo {
  name: string;
  capacity: number;
  estimated: boolean;
  parking: string;
  fee: string;
  access: string;
}

export interface ZoneData {
  id: string;
  name: string;
  city: string;
  lat: number;
  lon: number;
  radius: number;
  fetchedAt: string;
  supply: {
    lotSpaces: number;
    streetSpaces: number;
    parkingSpacesMapped: number;
    laneWays: number;
    lots: LotInfo[];
    lotCount: number;
  };
  roads: { totalKm: number; arterialKm: number };
  poiCounts: Record<string, number>;
}

export interface Report {
  id: string;
  lat: number;
  lon: number;
  status: ReportStatus;
  at: number;
}
