import type { IContributor } from 'bsmap';

export interface IImageData {
   readonly data: ArrayBuffer;
   readonly mimeType: string;
}

export interface IContributorImage extends IContributor {
   readonly _image: IImageData | null;
}

export interface IContributorImageUrl extends IContributor {
   readonly _imageUrl: string | null;
}
