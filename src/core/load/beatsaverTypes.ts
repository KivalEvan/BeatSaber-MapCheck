export interface IMapDetail {
   automapper: boolean;
   curator: string;
   description: string;
   id: string;
   metadata: IMapDetailMetadata;
   name: string;
   qualified: boolean;
   ranked: boolean;
   stats: IMapStats;
   uploaded: IInstant;
   uploader: IUserDetail;
   versions: IMapVersion[];
}

export interface IMapDetailMetadata {
   bpm: number;
   duration: number;
   levelAuthorName: string;
   songAuthorName: string;
   songName: string;
   songSubName: string;
}

export interface IMapStats {
   downloads: number;
   downvotes: number;
   plays: number;
   score: number;
   upvotes: number;
}

export interface IInstant {
   epochSeconds: number;
   nanosecondsOfSecond: number;
   value: number;
}

export interface IUserDetail {
   avatar: string;
   hash: string;
   id: number;
   name: string;
   stats: IUserStats;
   testplay: boolean;
}

export interface IUserStats {
   avgBpm: number;
   avgDuration: number;
   avgScore: number;
   diffStats: IUserDiffStats;
   firstUpload: IInstant;
   lastUpload: IInstant;
   rankedMaps: number;
   totalDownvotes: number;
   totalMaps: number;
   totalUpvotes: number;
}

export interface IUserDiffStats {
   easy: number;
   expert: number;
   expertplus: number;
   hard: number;
   normal: number;
   total: number;
}

export interface IMapVersion {
   coverURL: string;
   createdAt: IInstant;
   diffs: IMapDifficulty[];
   downloadURL: string;
   feedback: string;
   hash: string;
   key: string;
   previewURL: string;
   sageScore: number;
   state: 'Uploaded' | 'Testplay' | 'Published' | 'Feedback';
   testplayAt: IInstant;
   testpalys: IMapTestplay[];
}

export interface IMapDifficulty {
   bombs: number;
   characteristics:
      'Standard' | 'OneSaber' | 'NoArrows' | '_90Degree' | '_360Degree' | 'Lightshow' | 'Lawless';
   chroma: boolean;
   cinema: boolean;
   difficulty: 'Easy' | 'Normal' | 'Hard' | 'Expert' | 'ExpertPlus';
   events: number;
   length: number;
   me: boolean;
   ne: boolean;
   njs: number;
   notes: number;
   nps: number;
   obstacles: number;
   offset: number;
   paritySummary: IMapParitySummary;
   seconds: number;
   stars: number;
}

export interface IMapParitySummary {
   errors: number;
   resets: number;
   warn: number;
}

export interface IMapTestplay {
   createdAt: IInstant;
   feedback: string;
   feedbackAt: IInstant;
   user: IUserDetail;
   video: string;
}
