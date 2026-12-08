import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  GraduationCap,
  LayoutDashboard,
  BookOpen,
  Calendar,
  Users,
  Compass,
  FileCheck,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  BarChart3,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { UnifiedRole } from '../../utils/rbac';
import styles from './Sidebar.module.css';
import { IconButton } from '../IconButton/IconButton';

export interface NavItem {
  to: string;
  label: string | ((role: UnifiedRole) => string);
  icon: React.ReactNode;
  allowedUnifiedRoles: UnifiedRole[];
}

export interface SidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onMobileClose: () => void;
}

const ALL_NAV_ITEMS: NavItem[] = [
  {
    to: '/dashboard',
    label: (role) => `${role === 'MODERATOR' ? 'Moderator' : role === 'MENTOR' ? 'Mentor' : 'Student'} Dashboard`,
    icon: <LayoutDashboard size={20} />,
    allowedUnifiedRoles: ['STUDENT', 'MENTOR', 'MODERATOR'],
  },
  {
    to: '/hod/mentors',
    label: 'Mentor Assignments',
    icon: <UserPlus size={20} />,
    allowedUnifiedRoles: ['MODERATOR'],
  },
  {
    to: '/advising',
    label: (role) => role === 'MODERATOR' ? 'Advising Oversight' : 'Mentor Workspace',
    icon: <Users size={20} />,
    allowedUnifiedRoles: ['MENTOR', 'MODERATOR'],
  },
  {
    to: '/curriculum',
    label: 'Curriculum Catalog',
    icon: <BookOpen size={20} />,
    allowedUnifiedRoles: ['MODERATOR'],
  },
  {
    to: '/analytics',
    label: 'Institutional Analytics',
    icon: <BarChart3 size={20} />,
    allowedUnifiedRoles: ['MODERATOR'],
  },
  {
    to: '/plan',
    label: 'Degree Planner',
    icon: <Calendar size={20} />,
    allowedUnifiedRoles: ['STUDENT', 'MENTOR', 'MODERATOR'],
  },
  {
    to: '/audit',
    label: 'Degree Audit',
    icon: <FileCheck size={20} />,
    allowedUnifiedRoles: ['STUDENT', 'MENTOR', 'MODERATOR'],
  },
  {
    to: '/careers',
    label: 'Career Guidance',
    icon: <Compass size={20} />,
    allowedUnifiedRoles: ['STUDENT', 'MENTOR', 'MODERATOR'],
  },
  {
    to: '/admin',
    label: 'Admin Directory & CRUD',
    icon: <ShieldCheck size={20} />,
    allowedUnifiedRoles: ['MODERATOR'],
  },
  {
    to: '/profile',
    label: 'My Profile',
    icon: <User size={20} />,
    allowedUnifiedRoles: ['STUDENT', 'MENTOR', 'MODERATOR'],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onMobileClose,
}) => {
  const { unifiedRole, activeRole, user } = useAuth();
  const role: UnifiedRole = unifiedRole || 'STUDENT';
  const isStrictAdmin =
    activeRole === 'ADMIN' || (!activeRole && Boolean(user?.is_superuser));
  const isHod = activeRole === 'HOD';
  const isCoordinator = activeRole === 'COORDINATOR';
  const canOpenAdminDirectory = isStrictAdmin || isCoordinator;
  const canOpenHodMentorBoard = isHod || isCoordinator;

  const visibleNavItems = ALL_NAV_ITEMS.filter((item) => {
    if (item.to === '/admin') {
      return canOpenAdminDirectory;
    }
    if (item.to === '/hod/mentors') {
      return canOpenHodMentorBoard;
    }
    if (isStrictAdmin && ['/advising', '/plan', '/audit', '/careers'].includes(item.to)) {
      return false;
    }
    if (isHod && ['/plan', '/audit', '/careers'].includes(item.to)) {
      return false;
    }
    return item.allowedUnifiedRoles.includes(role);
  });

  return (
    <>
      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          className={styles.mobileBackdrop}
          onClick={onMobileClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={[
          styles.sidebar,
          isCollapsed ? styles.collapsed : '',
          isMobileOpen ? styles.mobileOpen : '',
        ]
          .filter(Boolean)
          .join(' ')}
        aria-label="Primary Navigation"
      >
        {/* Brand Header */}
        <div className={styles.brandHeader}>
          <div className={styles.logoBadge}>
            <GraduationCap size={22} className={styles.brandIcon} />
          </div>
          {!isCollapsed && (
            <div className={styles.brandText}>
              <span className={styles.brandName}>Academic Advisor</span>
              <span className={styles.brandSub}>Degree Engine</span>
            </div>
          )}

          {/* Mobile Close Button */}
          <div className={styles.mobileClose}>
            <IconButton
              icon={<X size={20} />}
              aria-label="Close navigation menu"
              onClick={onMobileClose}
              size="sm"
            />
          </div>
        </div>

        {/* Navigation List */}
        <nav className={styles.nav}>
          <ul className={styles.navList}>
            {visibleNavItems.map((item) => {
              let labelText = typeof item.label === 'function' ? item.label(role) : item.label;
              if (item.to === '/dashboard') {
                if (isStrictAdmin) labelText = 'Admin Overview';
                else if (isHod) labelText = 'HOD Dashboard';
                else if (isCoordinator) labelText = 'Coordinator Dashboard';
              }
              return (
                <li key={item.to} className={styles.navItem}>
                  <NavLink
                    to={item.to}
                    className={({ isActive }) =>
                      [styles.navLink, isActive ? styles.activeLink : '']
                        .filter(Boolean)
                        .join(' ')
                    }
                    title={isCollapsed ? labelText : undefined}
                    onClick={onMobileClose}
                  >
                    <span className={styles.icon}>{item.icon}</span>
                    {!isCollapsed && <span className={styles.label}>{labelText}</span>}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Footer with collapse toggle */}
        <div className={styles.sidebarFooter}>
          <button
            type="button"
            className={styles.collapseButton}
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
            {!isCollapsed && <span>Collapse Sidebar</span>}
          </button>
        </div>
      </aside>
    </>
  );
};
