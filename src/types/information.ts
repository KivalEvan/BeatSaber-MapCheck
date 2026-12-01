export interface IInformationRow {
   readonly id: string;
   readonly label: string;
   readonly values: readonly string[];
   readonly colors?: readonly string[];
   readonly paginate?: boolean;
}

export interface IInformationSummary {
   readonly fields: readonly IInformationSummaryField[];
}

export interface IInformationSummaryField {
   readonly id: string;
   readonly label: string;
   readonly values: readonly IInformationSummaryValue[];
}

export interface IInformationSummaryValue {
   readonly label?: string;
   readonly value: string;
}

export interface IInformationRequest {
   readonly loadId: string;
   readonly characteristic: string;
   readonly difficulty: string;
   readonly rounding: number;
   readonly duration: number | null;
}

export interface IInformationData {
   readonly summary: IInformationSummary | null;
   readonly rows: readonly IInformationRow[];
}
