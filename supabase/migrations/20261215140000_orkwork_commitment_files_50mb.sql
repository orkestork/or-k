-- Keep task documents within the storage plan's 50 MB per file.
update storage.buckets set file_size_limit = 52428800 where id = 'work-commitment-files';
