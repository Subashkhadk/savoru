from rest_framework import serializers
from .models import FoodPost, FoodImage

class FoodImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = FoodImage
        fields = ['image']

class FoodPostSerializer(serializers.ModelSerializer):
    images = FoodImageSerializer(many=True, read_only=True)
    author = serializers.ReadOnlyField(source='author.username')

    class Meta:
        model = FoodPost
        fields = ['id', 'author', 'dish_name', 'description', 'location', 'created_at', 'images']
