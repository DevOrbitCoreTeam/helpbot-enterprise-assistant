import React from "react";
import {
  Link,
  type LinkProps,
  NavLink,
  type NavLinkProps,
  useLocation,
} from "react-router-dom";
import { isSameRoute } from "../utils/navigation";

function isPlainLeftClick(event: React.MouseEvent<HTMLAnchorElement>): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.shiftKey
  );
}

/**
 * Drop-in replacement for React Router's NavLink that prevents pushing
 * duplicate history entries when clicking a link pointing to the exact
 * current route (pathname + search + hash).
 */
export const SafeNavLink: React.FC<NavLinkProps> = ({ to, onClick, ...rest }) => {
  const location = useLocation();

  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (typeof to === "string" && isPlainLeftClick(event) && isSameRoute(location, to)) {
      event.preventDefault();
    }
    onClick?.(event);
  };

  return <NavLink to={to} onClick={handleClick} {...rest} />;
};

/**
 * Drop-in replacement for React Router's Link that prevents pushing
 * duplicate history entries when clicking a link pointing to the exact
 * current route (pathname + search + hash).
 */
export const SafeLink: React.FC<LinkProps> = ({ to, onClick, ...rest }) => {
  const location = useLocation();

  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (typeof to === "string" && isPlainLeftClick(event) && isSameRoute(location, to)) {
      event.preventDefault();
    }
    onClick?.(event);
  };

  return <Link to={to} onClick={handleClick} {...rest} />;
};
