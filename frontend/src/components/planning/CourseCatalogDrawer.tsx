import React, { useState } from 'react';
import { AcademicTerm } from '../../api/academicRecords';
import { Course } from '../../api/curriculum';
import styles from './CourseCatalogDrawer.module.css';

export interface DragCoursePayload {
  itemId?: string;
  courseId?: string;
  courseCode?: string;
  fromTermId?: string;
  fromTermIndex?: number;
}

export interface CourseCatalogDrawerProps {
  courses: Course[];
  plannedCourseCodes: Set<string>;
  terms: AcademicTerm[];
  onAddCourse: (courseId: string, termId: string, termIndex: number) => void;
  curriculumCourseIds?: Set<string>;
  onDragPayloadStart?: (payload: DragCoursePayload) => void;
  onDragPayloadEnd?: () => void;
  isReadOnly?: boolean;
}

export const CourseCatalogDrawer: React.FC<CourseCatalogDrawerProps> = ({
  courses,
  plannedCourseCodes,
  terms,
  onAddCourse,
  curriculumCourseIds,
  onDragPayloadStart,
  onDragPayloadEnd,
  isReadOnly = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTermByCourse, setSelectedTermByCourse] = useState<Record<string, string>>({});
  const [showAllCourses, setShowAllCourses] = useState(false);

  const hasCurriculumFilter = Boolean(curriculumCourseIds && curriculumCourseIds.size > 0);

  const filteredCourses = courses.filter((c) => {
    if (hasCurriculumFilter && !showAllCourses && !curriculumCourseIds!.has(String(c.id))) {
      return false;
    }
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      c.code.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q)
    );
  });

  const handleSelectTerm = (courseId: string, termId: string) => {
    setSelectedTermByCourse((prev) => ({ ...prev, [courseId]: termId }));
  };

  const handleQuickAdd = (courseId: string) => {
    const termId = selectedTermByCourse[courseId] || (terms.length > 0 ? String(terms[0].id) : '');
    if (!termId) return;
    const termIdx = terms.findIndex((t) => String(t.id) === String(termId)) + 1;
    onAddCourse(courseId, termId, termIdx);
  };

  return (
    <aside className={styles.drawerContainer} data-testid="course-catalog-drawer">
      <header className={styles.drawerHeader}>
        <div className={styles.titleRow}>
          <h2 className={styles.drawerTitle}>Curriculum Courses</h2>
          <span className={styles.courseCountBadge} data-testid="catalog-count-badge">
            {filteredCourses.length} courses
          </span>
        </div>
        <input
          type="search"
          className={styles.searchBar}
          placeholder="Filter courses by code or title..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Filter courses"
          data-testid="catalog-search-input"
        />
        {hasCurriculumFilter && (
          <label className={styles.scopeToggleRow}>
            <input
              type="checkbox"
              checked={showAllCourses}
              onChange={(e) => setShowAllCourses(e.target.checked)}
            />
            <span>Include courses outside pinned curriculum</span>
          </label>
        )}
        {!isReadOnly && (
          <p className={styles.dragHint}>
            Drag any unplanned subject onto a semester column, or use &ldquo;+ Add&rdquo;.
          </p>
        )}
      </header>

      <div className={styles.courseList}>
        {filteredCourses.length === 0 ? (
          <div className={styles.emptySearch}>
            No curriculum courses match &ldquo;{searchQuery}&rdquo;
          </div>
        ) : (
          filteredCourses.map((c) => {
            const isPlanned = plannedCourseCodes.has(c.code);
            const isInCurriculum = !hasCurriculumFilter || curriculumCourseIds!.has(String(c.id));
            const isCardDraggable = !isReadOnly && !isPlanned && isInCurriculum;
            const currentSelectedTerm =
              selectedTermByCourse[c.id] || (terms[0] ? String(terms[0].id) : '');

            return (
              <div
                key={c.id}
                className={`${styles.catalogCard} ${isPlanned ? styles.alreadyPlanned : ''} ${
                  isReadOnly || !isInCurriculum ? styles.notDraggable : ''
                }`}
                draggable={isCardDraggable}
                onDragStart={(e) => {
                  if (!isCardDraggable) {
                    e.preventDefault();
                    return;
                  }
                  const dragPayload: DragCoursePayload = {
                    courseId: String(c.id),
                    courseCode: c.code,
                  };
                  const serialized = JSON.stringify(dragPayload);
                  onDragPayloadStart?.(dragPayload);
                  try {
                    e.dataTransfer.effectAllowed = 'copyMove';
                    e.dataTransfer.setData('application/json', serialized);
                    e.dataTransfer.setData('text/plain', serialized);
                  } catch {
                    // Shared ref fallback already populated via onDragPayloadStart
                  }
                }}
                onDragEnd={() => {
                  onDragPayloadEnd?.();
                }}
                data-testid={`catalog-card-${c.code}`}
              >
                <div className={styles.cardTop}>
                  <span className={styles.courseCode}>
                    {isCardDraggable && (
                      <span className={styles.dragGrip} aria-hidden="true">
                        ⋮⋮
                      </span>
                    )}
                    {c.code}
                  </span>
                  <span className={styles.credits}>{Number(c.credits).toFixed(1)} cr</span>
                </div>
                <p className={styles.courseTitle} title={c.title}>
                  {c.title}
                </p>

                <div className={styles.cardFooter}>
                  <div className={styles.statusIndicator}>
                    {isPlanned ? (
                      <span className={styles.plannedBadge}>Planned</span>
                    ) : !isInCurriculum ? (
                      <span className={styles.outsideCurriculumBadge}>Outside curriculum</span>
                    ) : (
                      <span style={{ color: 'var(--color-slate-500)', fontSize: '0.72rem' }}>
                        {isReadOnly ? 'Plan locked' : 'Drag to schedule'}
                      </span>
                    )}
                  </div>

                  {!isReadOnly && !isPlanned && isInCurriculum && terms.length > 0 && (
                    <div
                      className={styles.quickAddRow}
                      onMouseDown={(e) => e.stopPropagation()}
                    >
                      <select
                        className={styles.termSelect}
                        aria-label={`Select term for ${c.code}`}
                        value={currentSelectedTerm}
                        onChange={(e) => handleSelectTerm(c.id, e.target.value)}
                        data-testid={`select-term-${c.code}`}
                      >
                        {terms.map((t, idx) => (
                          <option key={t.id} value={t.id}>
                            T{idx + 1}: {t.code}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        className={styles.addBtn}
                        onClick={() => handleQuickAdd(c.id)}
                        aria-label={`Add ${c.code} to planned term`}
                        data-testid={`add-btn-${c.code}`}
                      >
                        + Add
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
