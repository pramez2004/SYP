"""Keep API list ordering and opt-in search consistent across collections."""

from django.db.models import Q
from rest_framework.exceptions import ValidationError
from rest_framework.filters import OrderingFilter
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.utils.urls import replace_query_param


class StableOrderingFilter(OrderingFilter):
    """Keep requested sort directions and use the primary key to break ties."""

    def get_ordering(self, request, queryset, view):
        ordering = super().get_ordering(request, queryset, view)
        unique_fields = {'pk', queryset.model._meta.pk.name}
        if ordering and not any(field.lstrip('-') in unique_fields for field in ordering):
            return [*ordering, 'pk']
        return ordering


def global_search_tokens(request):
    query = request.query_params.get('global_search', '').strip()
    if len(query) > 256:
        raise ValidationError({'global_search': 'Use at most 256 characters.'})
    return tuple(dict.fromkeys(query.lower().split()))


def filter_global_search(queryset, tokens, fields, extra_condition=None):
    """Match every token in any displayed field, preserving the collection's ordering."""
    for token in tokens:
        condition = Q()
        for field in fields:
            condition |= Q(**{f'{field}__icontains': token})
        if extra_condition is not None:
            condition |= extra_condition(token)
        queryset = queryset.filter(condition)
    return queryset


class OptionalPageNumberPagination(PageNumberPagination):
    """Keep existing array responses for callers that omit the page parameter."""

    def get_previous_link(self):
        if self.page.number == 2:
            return replace_query_param(self.request.build_absolute_uri(), self.page_query_param, 1)
        return super().get_previous_link()

    def list_response(self, request, records, serializer_class, **context):
        context = {'request': request, **context}
        if self.page_query_param not in request.query_params:
            return Response(serializer_class(records, many=True, context=context).data)
        page = self.paginate_queryset(records, request)
        data = serializer_class(page, many=True, context=context).data
        return self.get_paginated_response(data)
