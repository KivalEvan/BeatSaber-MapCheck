interface ISettingsFlag {
   [key: string]: boolean;
}

export type ThemeName = 'Dark' | 'Light' | 'Monochrome';

export type BeatNumbering = 'beattime' | 'jsontime' | 'realtime' | 'realtimems';

interface ISettingsLoad extends ISettingsFlag {
   audio: boolean;
   imageCover: boolean;
   imageContributor: boolean;
}

interface ISettingsChecks {
   persistent: boolean;
   preset: string;
}

export type SettingsTab = 'info' | 'checks' | 'stats' | 'compare' | 'settings';

type ISettingsShow = SettingsTab | 'lastVisited';

export interface ISettingsProps {
   version: number;
   load: ISettingsLoad;
   sorting: boolean;
   beatNumbering: BeatNumbering;
   infoRowCount: number;
   rounding: number;
   dataCheck: boolean;
   dataError: boolean;
   archiveSafetyChecks: boolean;
   deduplicateTime: boolean;
   theme: ThemeName;
   show: ISettingsShow;
   lastVisitedTab: SettingsTab;
   checks: ISettingsChecks;
   aprilFooled: number;
}
