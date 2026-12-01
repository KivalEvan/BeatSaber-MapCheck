import { Icon } from './Icon';
import { author, version } from '../../../package.json';
import footerStyles from './Footer.module.scss';
import buttonsStyles from './Buttons.module.scss';

const imagePath = (name: string) => `${import.meta.env.BASE_URL}img/${name}`;

export function Footer() {
   return (
      <footer class={footerStyles.footer}>
         <div class={footerStyles['footer__content']}>
            <div class={footerStyles['footer__creator']}>
               <a class={footerStyles['footer__author']} href="https://kivalevan.github.io/">
                  {author}
               </a>
               <a
                  href="https://ko-fi.com/I3I620UNJ"
                  target="_blank"
                  rel="noopener noreferrer"
                  class={`${buttonsStyles['action-button']} ${buttonsStyles['action-button--compact']} ${footerStyles['footer__support']}`}
               >
                  <img
                     class={footerStyles['footer__support-image']}
                     src={imagePath('kofi.png')}
                     width="20"
                     height="20"
                     alt=""
                  />
                  <span>Ko-fi</span>
                  <span class="visually-hidden"> (opens in a new tab)</span>
               </a>
               <a
                  class={footerStyles['footer__version']}
                  href="https://github.com/KivalEvan/BeatSaber-MapCheck/blob/main/CHANGELOG.md"
                  aria-label={`Version ${version} changelog`}
               >
                  v{version}
               </a>
            </div>
            <nav class={footerStyles['footer__links']} aria-label="Project links">
               <div class={footerStyles['footer__link-strip']}>
                  <a
                     class={footerStyles['footer__resource']}
                     href="https://github.com/KivalEvan/BeatSaber-MapCheck"
                  >
                     <span class={footerStyles['footer__resource-face']}>
                        Source
                        <Icon name="open-in-new" class={footerStyles['footer__resource-icon']} />
                     </span>
                  </a>
                  <a
                     class={footerStyles['footer__resource']}
                     href="https://github.com/KivalEvan/BeatSaber-MapCheck/issues"
                  >
                     <span class={footerStyles['footer__resource-face']}>
                        Report
                        <Icon name="open-in-new" class={footerStyles['footer__resource-icon']} />
                     </span>
                  </a>
                  <a
                     class={footerStyles['footer__resource']}
                     href="https://github.com/KivalEvan/BeatSaber-MapCheck/wiki"
                  >
                     <span class={footerStyles['footer__resource-face']}>
                        Wiki
                        <Icon name="open-in-new" class={footerStyles['footer__resource-icon']} />
                     </span>
                  </a>
                  <a
                     class={footerStyles['footer__resource']}
                     href="https://kivalevan.github.io/BeatSaber-MappingUtility/"
                  >
                     <span class={footerStyles['footer__resource-face']}>
                        Utility
                        <Icon name="open-in-new" class={footerStyles['footer__resource-icon']} />
                     </span>
                  </a>
               </div>
            </nav>
         </div>
      </footer>
   );
}
