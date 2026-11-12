import api from './client';

export type Trend = 'up' | 'down' | 'stable' | 'insufficient_data';

export interface WeeklyPoint {
  weekStart: string;        // ISO date (Monday)
  average: number | null;
}

// Pre-aggregated only. The server never includes member names, individual
// scores, notes or the leader's name in this payload.
export interface TeamOverview {
  id: string;
  name: string;
  memberCount: number;
  average: number | null;
  trend: Trend;
  participation: number | null; // 0–1, share of members with ≥1 check-in in the period
  weekly: WeeklyPoint[];
}

export interface CompanyOverview {
  days: number;
  teamCount: number;
  memberCount: number;
  average: number | null;
  trend: Trend;
  participation: number | null;
  weekly: WeeklyPoint[];
  teams: TeamOverview[];     // alphabetical by name
}

export async function getCompanyOverview(days = 30): Promise<CompanyOverview> {
  const { data } = await api.get(`/company/overview?days=${days}`);
  return data;
}
