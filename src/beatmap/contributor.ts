import type { IContributor } from 'bsmap';
import type { IImageData } from './image.ts';

export interface IContributorImage extends IContributor {
   readonly _image: IImageData | null;
}

export interface IContributorImageUrl extends IContributor {
   readonly _imageUrl: string | null;
}
