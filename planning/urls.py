from django.urls import path
from rest_framework.routers import DefaultRouter

from planning.views import AdvisorQueueView, PlanViewSet, WhatIfSimulationView

router = DefaultRouter()
router.register(r"plans", PlanViewSet, basename="degree-plan")

urlpatterns = [
    path("plans/what-if/", WhatIfSimulationView.as_view(), name="plan-what-if"),
    path("advising/queue/", AdvisorQueueView.as_view(), name="advising-queue"),
    # Support both hyphenated and underscored course mutation endpoints
    path(
        "plans/<uuid:pk>/add_course/",
        PlanViewSet.as_view({"post": "add_course"}),
        name="degree-plan-add-course-alias",
    ),
    path(
        "plans/<uuid:pk>/remove_course/",
        PlanViewSet.as_view({"post": "remove_course"}),
        name="degree-plan-remove-course-alias",
    ),
    path(
        "plans/<uuid:pk>/move_course/",
        PlanViewSet.as_view({"post": "move_course"}),
        name="degree-plan-move-course-alias",
    ),
] + router.urls

