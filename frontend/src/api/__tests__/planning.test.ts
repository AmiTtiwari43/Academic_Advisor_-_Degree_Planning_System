import { describe, it, expect, vi, beforeEach } from 'vitest';
import { apiClient } from '../client';
import { planningApi } from '../planning';

describe('planningApi endpoint contracts', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('calls /add-course/ with course_id and planned_term_id', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({} as never);

    await planningApi.addCourseToPlan('plan-1', {
      course: 'c-101',
      planned_term: 'term-1',
      term_index: 1,
      expected_row_version: 2,
    });

    expect(postSpy).toHaveBeenCalledWith('/api/v1/plans/plan-1/add-course/', {
      course_id: 'c-101',
      planned_term_id: 'term-1',
      term_index: 1,
      expected_row_version: 2,
    });
  });

  it('calls /remove-course/ with plan_item_id', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({} as never);

    await planningApi.removeCourseFromPlan('plan-1', 'item-1', 3);

    expect(postSpy).toHaveBeenCalledWith('/api/v1/plans/plan-1/remove-course/', {
      plan_item_id: 'item-1',
      expected_row_version: 3,
    });
  });

  it('calls /move-course/ with plan_item_id and target_term_id', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({} as never);

    await planningApi.moveCourseInPlan('plan-1', 'item-1', {
      target_term: 'term-2',
      target_term_index: 2,
    });

    expect(postSpy).toHaveBeenCalledWith('/api/v1/plans/plan-1/move-course/', {
      plan_item_id: 'item-1',
      target_term_id: 'term-2',
      target_term_index: 2,
    });
  });

  it('calls PATCH /plans/{id}/ with expected_row_version', async () => {
    const patchSpy = vi.spyOn(apiClient, 'patch').mockResolvedValue({} as never);

    await planningApi.updatePlan('plan-1', {
      name: 'Updated Name',
      row_version: 4,
    });

    expect(patchSpy).toHaveBeenCalledWith('/api/v1/plans/plan-1/', {
      expected_row_version: 4,
      name: 'Updated Name',
    });
  });

  it('calls /diff/ with v1 and v2 query params and /plans/what-if/', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({} as never);
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({} as never);

    await planningApi.comparePlanVersions('plan-1', 1, 2);
    expect(getSpy).toHaveBeenCalledWith('/api/v1/plans/plan-1/diff/', {
      params: { v1: 1, v2: 2 },
    });

    await planningApi.simulateWhatIf({
      student_record_id: 'rec-1',
      target_curriculum_version_id: 'cur-2',
      plan_id: 'plan-1',
    });
    expect(postSpy).toHaveBeenCalledWith('/api/v1/plans/what-if/', {
      student_record_id: 'rec-1',
      target_curriculum_version_id: 'cur-2',
      plan_id: 'plan-1',
    });
  });
});
