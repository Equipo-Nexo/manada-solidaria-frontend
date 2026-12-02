import { baseAuthenticatedApi } from "@common/app/services/base/baseAuthenticatedApi";
import type {
  CreateAnimalPostRequest,
  EditAnimalPostMutationRequest,
  GetAnimalPostsRequest,
  UpdateAnimalPostStatusRequest,
} from "./requests/animalPostRequests";
import type { AnimalPostResponse } from "./responses/animalPostResponses";
import type { Page } from "@/common/app/types/Page";

const getAnimalPostsQuery = ({
  status,
  type,
  animalType,
  animalSize,
  animalGender,
  animalAge,
  animalColor,
  page = 0,
  size = 10,
}: GetAnimalPostsRequest) => ({
  url: "/animal-posts",
  params: {
    ...(status && { status }),
    ...(type && { type }),
    ...(animalType && { animalType }),
    ...(animalSize && { animalSize }),
    ...(animalGender && { animalGender }),
    ...(animalAge && { animalAge }),
    ...(animalColor && { animalColor }),
    page,
    size,
  },
});

export const animalPostsApi = baseAuthenticatedApi.injectEndpoints({
  endpoints: (builder) => ({
    getAnimalPosts: builder.query<Page<AnimalPostResponse>, GetAnimalPostsRequest>({
      query: getAnimalPostsQuery,
      providesTags: ["AnimalPosts"],
    }),
    getAnimalPostsForScroll: builder.infiniteQuery<
      Page<AnimalPostResponse>,
      Omit<GetAnimalPostsRequest, "page">,
      number
    >({
      infiniteQueryOptions: {
        initialPageParam: 0,
        getNextPageParam: (lastPage) =>
          lastPage.last || lastPage.number + 1 >= lastPage.totalPages
            ? undefined
            : lastPage.number + 1,
      },
      query: ({ queryArg, pageParam }) =>
        getAnimalPostsQuery({ ...queryArg, page: pageParam }),
      providesTags: ["AnimalPosts"],
    }),
    getAnimalPost: builder.query<AnimalPostResponse, string>({
      query: (postId) => `/animal-posts/${postId}`,
      providesTags: ["AnimalPosts"],
    }),

    deleteAnimalPost: builder.mutation<void, string>({
      query: (postId) => ({
        url: `/animal-posts/${postId}`,
        method: "DELETE",
      }),
      invalidatesTags: ["AnimalPosts", "userPosts"],
    }),

    editAnimalPost: builder.mutation<void, EditAnimalPostMutationRequest>({
      query: ({ postId, body }) => ({
        url: `/animal-posts/${postId}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["AnimalPosts", "userPosts"],
    }),

    updateAnimalPostStatus: builder.mutation<AnimalPostResponse, UpdateAnimalPostStatusRequest>({
      query: ({ postId, status }) => ({
        url: `/animal-posts/${postId}/status`,
        method: "PATCH",
        body: { status },
      }),
      invalidatesTags: ["AnimalPosts", "userPosts", "map"],
    }),

    createAnimalPost: builder.mutation<AnimalPostResponse, CreateAnimalPostRequest>({
      query: (body) => ({
        url: "/animal-posts",
        method: "POST",
        body,
      }),
      invalidatesTags: ["AnimalPosts", "userPosts"],
    }),

    likeAnimalPost: builder.mutation<void, string>({
      query: (animalPostId) => ({
        url: `/animal-posts/${animalPostId}/like`,
        method: "POST",
      }),
      invalidatesTags: ["AnimalPosts"],
    }),

    dislikeAnimalPost: builder.mutation<void, string>({
      query: (animalPostId) => ({
        url: `/animal-posts/${animalPostId}/dislike`,
        method: "POST",
      }),
      invalidatesTags: ["AnimalPosts"],
    }),
  }),
  overrideExisting: false,
});

export const {
  useCreateAnimalPostMutation,
  useDeleteAnimalPostMutation,
  useGetAnimalPostQuery,
  useGetAnimalPostsQuery,
  useGetAnimalPostsForScrollInfiniteQuery,
  useUpdateAnimalPostStatusMutation,
  useEditAnimalPostMutation,
  useLikeAnimalPostMutation,
  useDislikeAnimalPostMutation,
} = animalPostsApi;
