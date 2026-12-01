import { Icon } from './Icon';
import { author, version } from '../../../package.json';
import footerStyles from './Footer.module.scss';
import buttonsStyles from './Buttons.module.scss';

const projectRepository = 'https://github.com/KivalEvan/BeatSaber-MapCheck';
const projectLinks = [
   { label: 'Source', href: projectRepository },
   { label: 'Report', href: projectRepository + '/issues' },
   { label: 'Wiki', href: projectRepository + '/wiki' },
   { label: 'Utility', href: 'https://kivalevan.github.io/BeatSaber-MappingUtility/' },
];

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
                     src={`${import.meta.env.BASE_URL}img/kofi.png`}
                     width="20"
                     height="20"
                     alt=""
                  />
                  <span>Ko-fi</span>
                  <span class="visually-hidden"> (opens in a new tab)</span>
               </a>
               <a
                  class={footerStyles['footer__version']}
                  href={projectRepository + '/blob/main/CHANGELOG.md'}
                  aria-label={`Version ${version} changelog`}
               >
                  v{version}
               </a>
            </div>
            <nav class={footerStyles['footer__links']} aria-label="Project links">
               <div class={footerStyles['footer__link-strip']}>
                  {projectLinks.map(({ label, href }) => (
                     <a class={footerStyles['footer__resource']} href={href}>
                        <span class={footerStyles['footer__resource-face']}>
                           {label}
                           <Icon name="open-in-new" class={footerStyles['footer__resource-icon']} />
                        </span>
                     </a>
                  ))}
               </div>
            </nav>
         </div>
      </footer>
   );
}
