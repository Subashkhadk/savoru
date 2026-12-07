from rest_framework import generics, permissions
from .models import FoodPost
from .serializers import FoodPostSerializer

class FoodPostListCreateView(generics.ListCreateAPIView):
    queryset = FoodPost.objects.all().order_by('-created_at')
    serializer_class = FoodPostSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]

    def perform_create(self, serializer):
        serializer.save(author=self.request.user)

class FoodPostDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = FoodPost.objects.all()
    serializer_class = FoodPostSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]
