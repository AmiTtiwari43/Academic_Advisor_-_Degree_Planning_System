import React from 'react';
import { AcademicTerm } from '../../api/academicRecords';
import {
  PlanItem,
  PlanSimulationReport,
} from '../../api/planning';
import { SessionSubjectDecision } from '../../types';
import { DragCoursePayload } from './CourseCatalogDrawer';
import { SemesterColumn } from './SemesterColumn';
import styles from './SemesterColumnGrid.module.css';

export interface SemesterColumnGridProps {
  terms: AcademicTerm[];
  items: PlanItem[];
  simulationReport?: PlanSimulationReport | null;
  onRemoveCourse: (itemId: string) => void;
  onMoveCourse: (itemId: string, targetTermId: string, targetTermIndex: number) => void;
  onDropCourse: (payload: DragCoursePayload, targetTermId: string, targetTermIndex: number) => void;
  getActiveDragPayload?: () => DragCoursePayload | null;
  onDragPayloadStart?: (payload: DragCoursePayload) => void;
  onDragPayloadEnd?: () => void;
  mentorDecisionsByCode?: Record<string, SessionSubjectDecision>;
  isReadOnly?: boolean;
}

export const SemesterColumnGrid: React.FC<SemesterColumnGridProps> = ({
  terms,
  items = [],
  simulationReport,
  onRemoveCourse,
  onMoveCourse,
  onDropCourse,
  getActiveDragPayload,
  onDragPayloadStart,
  onDragPayloadEnd,
  mentorDecisionsByCode = {},
  isReadOnly = false,
}) => {
  const safeItems = Array.isArray(items) ? items : [];

  return (
    <div className={styles.gridContainer} data-testid="semester-column-grid">
      <div className={styles.gridActions}>
        <span className={styles.termCount}>
          Displaying {terms.length} Planned Semester{terms.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className={styles.columnsWrapper}>
        {terms.map((term, idx) => {
          const termIndex = idx + 1;
          const termItems = safeItems.filter(
            (it) => String(it.planned_term) === String(term.id) || it.term_index === termIndex
          );

          const termStatus = simulationReport?.terms.find(
            (t) => String(t.term_id) === String(term.id) || t.term_index === termIndex
          );

          return (
            <SemesterColumn
              key={term.id}
              term={term}
              termIndex={termIndex}
              items={termItems}
              termStatus={termStatus}
              allTerms={terms}
              onRemoveCourse={onRemoveCourse}
              onMoveCourse={onMoveCourse}
              onDropCourse={onDropCourse}
              getActiveDragPayload={getActiveDragPayload}
              onDragPayloadStart={onDragPayloadStart}
              onDragPayloadEnd={onDragPayloadEnd}
              mentorDecisionsByCode={mentorDecisionsByCode}
              isReadOnly={isReadOnly}
            />
          );
        })}
      </div>
    </div>
  );
};
