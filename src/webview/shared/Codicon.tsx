import React from 'react';

interface Props {
  name: string;
  style?: React.CSSProperties;
  title?: string;
  className?: string;
}

export function Codicon({ name, style, title, className }: Props) {
  const spin = name.endsWith('~spin');
  const iconName = spin ? name.slice(0, -5) : name;
  const classes = [
    'codicon',
    `codicon-${iconName}`,
    ...(spin ? ['codicon-modifier-spin'] : []),
    ...(className ? [className] : []),
  ].join(' ');
  return (
    <i
      className={classes}
      style={style}
      title={title}
      aria-hidden="true"
    />
  );
}
