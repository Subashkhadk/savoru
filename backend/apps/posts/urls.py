from django.urls import path
from .views import FoodPostListCreateView, FoodPostDetailView

urlpatterns = [
    path('', FoodPostListCreateView.as_view(), name='post-list-create'),
    path('<int:pk>/', FoodPostDetailView.as_view(), name='post-detail'),
]
