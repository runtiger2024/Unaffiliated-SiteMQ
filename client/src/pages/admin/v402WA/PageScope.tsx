import { useWASession } from './core';
import type { ReactNode } from 'react';
export function WAPageScope({children}:{children:ReactNode}) {const scope=useWASession();return <section key={`${scope.accountId}:${scope.epoch}`}>{children}</section>;}
