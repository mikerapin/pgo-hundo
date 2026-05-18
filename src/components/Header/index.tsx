import { LogoLink } from '../LogoLink';
import { SelectEvent } from '../SelectEvent';

export const Header = () => {
  return (
    <header>
      <nav>
        <ul>
          <li>
            <LogoLink />
          </li>
        </ul>
        <ul>
          <li><a href="/admin">Admin</a></li>
          <li><SelectEvent /></li>
        </ul>
      </nav>
    </header>
  );
};